import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  buildNarrative,
  EVIDENCE_CHECKLISTS,
} from "./lib/narratives";
import { downloadPacket } from "./lib/packet";
import {
  clearSavedCase,
  clearSavedReceipt,
  readReceipt,
  readSavedDraft,
  saveDraft,
  saveReceipt,
  type CheckoutReceipt,
} from "./lib/storage";
import {
  DISPUTE_REASONS,
  EMPTY_DRAFT,
  REASON_LABELS,
  type PacketDraft,
} from "./lib/types";
import { isPacketDraft, validateDraft } from "./lib/validation";

class RequestError extends Error {
  code: string;

  constructor(message: string, code = "REQUEST_FAILED") {
    super(message);
    this.name = "RequestError";
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readApiResponse(
  response: Response,
  fallbackMessage: string,
): Promise<Record<string, unknown>> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new RequestError("The server returned an unreadable response.");
  }

  if (!isRecord(payload)) {
    throw new RequestError("The server returned an invalid response.");
  }
  if (!response.ok) {
    const message =
      typeof payload.error === "string" ? payload.error : fallbackMessage;
    const code = typeof payload.code === "string" ? payload.code : "REQUEST_FAILED";
    throw new RequestError(message, code);
  }
  return payload;
}

function isSessionId(value: unknown): value is string {
  return typeof value === "string" && /^cs_(test|live)_[A-Za-z0-9]+$/.test(value);
}

function isDraftId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function cleanCheckoutQuery(): void {
  const params = new URLSearchParams(window.location.search);
  params.delete("checkout");
  params.delete("draft_id");
  params.delete("session_id");
  const search = params.toString();
  const url = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
  window.history.replaceState(window.history.state, "", url);
}

function App() {
  const [draft, setDraft] = useState<PacketDraft>(EMPTY_DRAFT);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [isCheckingOut, setIsCheckingOut] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isPaid, setIsPaid] = useState(false);
  const [recovery, setRecovery] = useState<CheckoutReceipt | null>(null);
  const handledReceipt = useRef("");

  const evidenceItems = useMemo(
    () => EVIDENCE_CHECKLISTS[draft.reason],
    [draft.reason],
  );
  const narrative = useMemo(() => buildNarrative(draft), [draft]);
  const checkedCount = draft.checkedEvidenceIds.length;

  useEffect(() => {
    const saved = readSavedDraft();
    if (saved.value) {
      setDraft(saved.value);
    }
    if (saved.error) {
      setNotice(saved.error);
    }
    setDraftLoaded(true);
  }, []);

  useEffect(() => {
    if (!draftLoaded) {
      return;
    }
    const storageError = saveDraft(draft);
    if (storageError) {
      setNotice(storageError);
    }
  }, [draft, draftLoaded]);

  const verifySession = useCallback(async (receipt: CheckoutReceipt) => {
    setIsVerifying(true);
    setNotice("Verifying payment and restoring your case…");
    try {
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: receipt.sessionId,
          draftId: receipt.draftId,
        }),
      });
      const result = await readApiResponse(
        response,
        "Payment could not be verified.",
      );
      if (result.paid !== true || !isPacketDraft(result.draft)) {
        throw new RequestError("The verified case data is invalid.", "INVALID_DRAFT");
      }

      setDraft(result.draft);
      setIsPaid(true);
      setRecovery(null);
      const receiptError = saveReceipt({ ...receipt, savedAt: Date.now() });
      if (receiptError) {
        setNotice(`${receiptError} Keep this tab open until you download the packet.`);
      } else {
        setNotice("Payment verified. Your packet is ready to download.");
      }
      cleanCheckoutQuery();
    } catch (error) {
      setIsPaid(false);
      const retryable =
        !(error instanceof RequestError) ||
        [
          "DRAFT_TEMPORARILY_UNAVAILABLE",
          "PAYMENT_VERIFY_FAILED",
          "STRIPE_UNAVAILABLE",
        ].includes(error.code);
      if (retryable) {
        setRecovery(receipt);
      } else {
        setRecovery(null);
      }
      setNotice(
        error instanceof Error
          ? error.message
          : "Payment verification failed. Please retry.",
      );
    } finally {
      setIsVerifying(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") === "cancelled") {
      const clearError = clearSavedReceipt();
      cleanCheckoutQuery();
      setNotice(
        clearError ??
          "Checkout was cancelled. Your draft is still saved in this browser.",
      );
      return;
    }

    const sessionId = params.get("session_id");
    const draftId = params.get("draft_id");
    if (
      params.get("checkout") === "success" &&
      (sessionId === null || draftId === null)
    ) {
      cleanCheckoutQuery();
      setNotice("Stripe returned without a complete case recovery reference. Your payment was not verified.");
      return;
    }
    if (sessionId !== null || draftId !== null) {
      if (!isSessionId(sessionId) || !isDraftId(draftId)) {
        cleanCheckoutQuery();
        setNotice("The checkout return link is incomplete or invalid.");
        return;
      }
      const token = `${sessionId}:${draftId}`;
      if (handledReceipt.current !== token) {
        handledReceipt.current = token;
        void verifySession({ sessionId, draftId, savedAt: Date.now() });
      }
      return;
    }

    const savedReceipt = readReceipt();
    if (savedReceipt.error) {
      setNotice(savedReceipt.error);
    }
    if (savedReceipt.value) {
      const token = `${savedReceipt.value.sessionId}:${savedReceipt.value.draftId}`;
      if (handledReceipt.current !== token) {
        handledReceipt.current = token;
        void verifySession(savedReceipt.value);
      }
    }
  }, [verifySession]);

  function updateDraft(changes: Partial<PacketDraft>): void {
    setDraft((current) => ({ ...current, ...changes }));
    setFormErrors([]);
  }

  function setReason(reason: PacketDraft["reason"]): void {
    updateDraft({
      reason,
      checkedEvidenceIds: [],
      transactionSignals:
        reason === "fraudulent" ? draft.transactionSignals : "",
      fulfillmentDetails:
        reason === "fraudulent" || reason === "product_not_received"
          ? draft.fulfillmentDetails
          : "",
      trackingReference:
        reason === "fraudulent" || reason === "product_not_received"
          ? draft.trackingReference
          : "",
      listingDescription:
        reason === "product_unacceptable" ? draft.listingDescription : "",
      policyDetails: reason === "fraudulent" ? "" : draft.policyDetails,
      resolutionDetails:
        reason === "product_unacceptable" ? draft.resolutionDetails : "",
    });
  }

  function toggleEvidence(id: string): void {
    const checked = new Set(draft.checkedEvidenceIds);
    if (checked.has(id)) {
      checked.delete(id);
    } else {
      checked.add(id);
    }
    updateDraft({ checkedEvidenceIds: [...checked] });
  }

  async function handleCheckout(): Promise<void> {
    const errors = validateDraft(draft);
    if (errors.length > 0) {
      setFormErrors(errors);
      setNotice("Review the case details highlighted below before checkout.");
      return;
    }

    setIsCheckingOut(true);
    setNotice("Saving your draft and opening secure checkout…");
    try {
      const checkoutResponse = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const checkout = await readApiResponse(
        checkoutResponse,
        "Secure checkout could not be started.",
      );
      if (
        !isDraftId(checkout.draftId) ||
        !isSessionId(checkout.sessionId) ||
        typeof checkout.url !== "string"
      ) {
        throw new RequestError("Stripe returned an invalid checkout response.");
      }

      const checkoutUrl = new URL(checkout.url);
      if (checkoutUrl.origin !== "https://checkout.stripe.com") {
        throw new RequestError("The checkout link was not a trusted Stripe URL.");
      }
      const receipt = {
        sessionId: checkout.sessionId,
        draftId: checkout.draftId,
        savedAt: Date.now(),
      };
      const storageError = saveReceipt(receipt);
      if (storageError) {
        setNotice(`${storageError} The return URL can still restore this case.`);
      }
      window.location.assign(checkoutUrl.toString());
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Checkout could not be started. Please retry.",
      );
      setIsCheckingOut(false);
    }
  }

  function handleClearDraft(): void {
    const confirmed = window.confirm(
      "Clear this browser's saved case and checkout recovery details?",
    );
    if (!confirmed) {
      return;
    }
    const clearError = clearSavedCase();
    if (clearError) {
      setNotice(clearError);
      return;
    }
    setDraft(EMPTY_DRAFT);
    setFormErrors([]);
    setIsPaid(false);
    setRecovery(null);
    setNotice("Saved case and checkout details cleared from this browser.");
  }

  function handleStartNewCase(): void {
    if (
      (JSON.stringify(draft) !== JSON.stringify(EMPTY_DRAFT) || isPaid) &&
      !window.confirm(
        "Start a new case? Your current case and checkout recovery details will be cleared from this browser.",
      )
    ) {
      return;
    }

    const clearError = clearSavedCase();
    if (clearError) {
      setNotice(clearError);
      return;
    }

    cleanCheckoutQuery();
    handledReceipt.current = "";
    setDraft(EMPTY_DRAFT);
    setFormErrors([]);
    setIsPaid(false);
    setRecovery(null);
    setNotice("New case started. Your previous case and checkout details were cleared.");
  }

  async function handleDownload(): Promise<void> {
    try {
      await downloadPacket(draft);
      setNotice("PDF downloaded. Review the draft and attach your original evidence before submitting.");
    } catch (error) {
      console.error("Packet PDF generation failed", error);
      setNotice("The PDF could not be generated in this browser. Try a current browser or retry.");
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    void handleCheckout();
  }

  const hasCaseIdentity = Boolean(draft.orderId.trim() && draft.productName.trim());

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="CaseKit home">
          <span className="brand-mark" aria-hidden="true">C</span>
          <span>casekit</span>
        </a>
        <a className="topbar-link" href="#how-it-works">How it works</a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> MADE FOR BUSY MERCHANTS</p>
          <h1>Make your case.<br /><span>Clearly.</span></h1>
          <p className="hero-lede">
            Turn the facts you already have into a structured chargeback response draft and a reason-specific evidence checklist.
          </p>
          <div className="hero-points">
            <span><span className="check-mark">✓</span> One case at a time</span>
            <span><span className="check-mark">✓</span> No Shopify connection needed</span>
          </div>
        </div>
        <div className="price-card" aria-label="One-time price: 12 dollars">
          <span className="price-label">ONE RESPONSE PACKET</span>
          <div className="price-amount"><span>$</span>12</div>
          <span className="price-caption">one-time purchase · no subscription</span>
          <div className="price-rule" />
          <span className="price-footnote">Secure payment by Stripe</span>
        </div>
      </section>

      <div className="notice-region" aria-live="polite">
        {notice && (
          <div className={`notice ${isPaid ? "notice-success" : ""}`} role="status">
            <span className="notice-icon" aria-hidden="true">{isPaid ? "✓" : "i"}</span>
            <span>{notice}</span>
            {recovery && (
              <button
                className="text-button notice-retry"
                type="button"
                disabled={isVerifying}
                onClick={() => void verifySession(recovery)}
              >
                {isVerifying ? "Restoring…" : "Retry restore"}
              </button>
            )}
          </div>
        )}
      </div>

      <div className="workspace-grid">
        <form className="case-form card" onSubmit={handleSubmit} noValidate>
          <div className="section-heading">
            <div className="section-number">01</div>
            <div>
              <p className="eyebrow">YOUR CASE</p>
              <h2>Start with the details</h2>
            </div>
          </div>
          <p className="section-intro">
            Add only facts you can support with your records. You can edit the response before using it.
          </p>

          {formErrors.length > 0 && (
            <div className="form-errors" role="alert">
              <strong>Check these details:</strong>
              <ul>
                {formErrors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            </div>
          )}

          <fieldset className="editable-fields" disabled={isPaid || isVerifying}>
          <fieldset className="reason-fieldset">
            <legend>What is the dispute reason?</legend>
            <div className="reason-options">
              {DISPUTE_REASONS.map((reason) => (
                <label
                  className={`reason-option ${draft.reason === reason ? "selected" : ""}`}
                  key={reason}
                >
                  <input
                    type="radio"
                    name="reason"
                    value={reason}
                    checked={draft.reason === reason}
                    onChange={() => setReason(reason)}
                  />
                  <span className="radio-indicator" />
                  <span>{REASON_LABELS[reason]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="field-grid">
            <label className="field">
              <span>Order number or case reference <span className="required">*</span></span>
              <input
                autoComplete="off"
                maxLength={120}
                value={draft.orderId}
                onChange={(event) => updateDraft({ orderId: event.target.value })}
                placeholder="e.g. #1042"
                required
              />
            </label>
            <label className="field">
              <span>Product or service <span className="required">*</span></span>
              <input
                autoComplete="off"
                maxLength={200}
                value={draft.productName}
                onChange={(event) => updateDraft({ productName: event.target.value })}
                placeholder="What was purchased?"
                required
              />
            </label>
          </div>
          <label className="field field-date">
            <span>Order date <span className="optional">OPTIONAL</span></span>
            <input
              type="date"
              value={draft.orderDate}
              onChange={(event) => updateDraft({ orderDate: event.target.value })}
            />
          </label>

          {draft.reason === "fraudulent" && (
            <label className="field">
              <span>Transaction or account signals <span className="optional">OPTIONAL</span></span>
              <textarea
                maxLength={3000}
                rows={4}
                value={draft.transactionSignals}
                onChange={(event) => updateDraft({ transactionSignals: event.target.value })}
                placeholder="Only note results already in your records, such as an authorization result or relevant account history. Never enter card numbers or security codes."
              />
            </label>
          )}

          {(draft.reason === "product_not_received" || draft.reason === "fraudulent") && (
            <div className="field-grid">
              <label className="field">
                <span>Shipping &amp; delivery timeline <span className="optional">OPTIONAL</span></span>
                <textarea
                  maxLength={3000}
                  rows={4}
                  value={draft.fulfillmentDetails}
                  onChange={(event) => updateDraft({ fulfillmentDetails: event.target.value })}
                  placeholder="e.g., Order processed Nov 24, shipped Nov 25 via USPS, last scanned at regional hub Nov 29."
                />
              </label>
              <label className="field">
                <span>Carrier &amp; tracking number <span className="optional">OPTIONAL</span></span>
                <input
                  maxLength={1000}
                  value={draft.trackingReference}
                  onChange={(event) => updateDraft({ trackingReference: event.target.value })}
                  placeholder="e.g., USPS 9400111899223456789012"
                />
              </label>
            </div>
          )}

          {draft.reason === "product_unacceptable" && (
            <label className="field">
              <span>Product listing as shown at purchase <span className="optional">OPTIONAL</span></span>
              <textarea
                maxLength={3000}
                rows={4}
                value={draft.listingDescription}
                onChange={(event) => updateDraft({ listingDescription: event.target.value })}
                placeholder="Summarize the description or specifications in the original listing."
              />
            </label>
          )}

          <label className="field">
            <span>Customer messages relevant to the dispute <span className="optional">OPTIONAL</span></span>
            <textarea
              maxLength={3000}
              rows={4}
              value={draft.customerMessages}
              onChange={(event) => updateDraft({ customerMessages: event.target.value })}
              placeholder="Summarize only relevant messages. Consider removing names, emails, and other details you do not need."
            />
          </label>
          {draft.reason !== "fraudulent" && (
            <label className="field">
              <span>Policy disclosed at purchase <span className="optional">OPTIONAL</span></span>
              <textarea
                maxLength={3000}
                rows={3}
                value={draft.policyDetails}
                onChange={(event) => updateDraft({ policyDetails: event.target.value })}
                placeholder="Relevant shipping, return, refund, or replacement terms."
              />
            </label>
          )}
          {draft.reason === "product_unacceptable" && (
            <label className="field">
              <span>Return, refund, or replacement details <span className="optional">OPTIONAL</span></span>
              <textarea
                maxLength={3000}
                rows={3}
                value={draft.resolutionDetails}
                onChange={(event) => updateDraft({ resolutionDetails: event.target.value })}
                placeholder="Describe any resolution actually offered or completed."
              />
            </label>
          )}

          <fieldset className="checklist-fieldset">
            <legend>
              Evidence checklist
              <span className="checklist-count">{checkedCount}/{evidenceItems.length} have</span>
            </legend>
            <p className="field-help">Check an item when you have matching evidence ready to attach.</p>
            <div className="checklist">
              {evidenceItems.map((item) => (
                <label className="checklist-item" key={item.id}>
                  <input
                    type="checkbox"
                    checked={draft.checkedEvidenceIds.includes(item.id)}
                    onChange={() => toggleEvidence(item.id)}
                  />
                  <span className="custom-checkbox" aria-hidden="true">✓</span>
                  <span className="checklist-copy">
                    <strong>{item.label}</strong>
                    <small>{item.note}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          </fieldset>

          <div className="form-footer">
            <div className="form-actions">
              {isPaid ? (
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => void handleDownload()}
                >
                  Download my packet <span aria-hidden="true">↓</span>
                </button>
              ) : (
                <button
                  className="button button-primary"
                  type="submit"
                  disabled={isCheckingOut || isVerifying}
                >
                  {isCheckingOut ? "Opening secure checkout…" : "Build my packet — $12"}
                  {!isCheckingOut && <span aria-hidden="true">→</span>}
                </button>
              )}
              <button
                className="button button-secondary"
                type="button"
                disabled={!draftLoaded || isCheckingOut || isVerifying}
                onClick={handleStartNewCase}
              >
                Start new case
              </button>
            </div>
            <span className="secure-caption">
              <span aria-hidden="true">{isPaid ? "✓" : "▣"}</span>{" "}
              {isPaid ? "Paid - ready to download" : "Secure one-time checkout"}
            </span>
          </div>
          <p className="form-disclaimer">
            Your response and checklist are a draft for review. You submit the final response through your payment processor.
          </p>
        </form>

        <aside className="side-column">
          <section className="preview-card card">
            <div className="preview-topline">
              <div>
                <p className="eyebrow">LIVE PREVIEW</p>
                <h2>Your response outline</h2>
              </div>
              <span className="preview-badge">DRAFT</span>
            </div>
            {hasCaseIdentity ? (
              <>
                <div className="preview-meta">
                  <span>{REASON_LABELS[draft.reason]}</span>
                  <span>{draft.orderId}</span>
                </div>
                <pre className="narrative-preview">{narrative}</pre>
              </>
            ) : (
              <div className="preview-empty">
                <span className="document-icon" aria-hidden="true">▤</span>
                <p>Your reason-matched narrative will take shape as you add case details.</p>
              </div>
            )}
            {isPaid && (
              <button
                className="button button-download"
                type="button"
                onClick={() => void handleDownload()}
              >
                Download PDF <span aria-hidden="true">↓</span>
              </button>
            )}
          </section>

          <section className="privacy-card">
            <div className="privacy-icon" aria-hidden="true">⌑</div>
            <div>
              <h3>Your case stays yours</h3>
              <p>
                Your form is saved in this browser until you clear it. When you start checkout, a temporary copy is stored in Cloudflare KV for up to 24 hours so another browser can restore it after payment. We do not upload evidence files.
              </p>
              <p className="privacy-reminder">
                Do not enter full card numbers or security codes. Clear saved data before leaving a shared device.
              </p>
            </div>
            <button className="text-button clear-button" type="button" onClick={handleClearDraft}>
              Clear saved case
            </button>
          </section>

          <section className="how-card" id="how-it-works">
            <p className="eyebrow">HOW IT WORKS</p>
            <ol>
              <li><span>1</span><div><strong>Add case facts</strong><small>Use details you can verify.</small></div></li>
              <li><span>2</span><div><strong>Review your outline</strong><small>See a checklist for this dispute reason.</small></div></li>
              <li><span>3</span><div><strong>Download your packet</strong><small>Pay once, then export a PDF.</small></div></li>
            </ol>
          </section>

          <section className="another-packet-card">
            <h3>Need another packet?</h3>
            <p>Start fresh to prepare a response for a different dispute.</p>
            <button
              className="button button-secondary"
              type="button"
              disabled={!draftLoaded || isCheckingOut || isVerifying}
              onClick={handleStartNewCase}
            >
              Start new case
            </button>
          </section>
        </aside>
      </div>

      <footer className="page-footer">
        <span>CaseKit · Independent tool, not affiliated with Shopify or any payment processor.</span>
        <span>Not legal or banking advice. No outcome is guaranteed.</span>
      </footer>
    </main>
  );
}

export default App;
