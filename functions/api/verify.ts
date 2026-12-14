import {
  hasPaymentConfiguration,
  isCheckoutSessionId,
  isDraftId,
  isSameOrigin,
  isValidDraft,
  jsonResponse,
  readJsonBody,
  type PagesContext,
} from "../_shared";

interface StripePriceSummary {
  [key: string]: unknown;
}

interface StripeSession {
  id?: unknown;
  mode?: unknown;
  payment_status?: unknown;
  amount_subtotal?: unknown;
  amount_total?: unknown;
  currency?: unknown;
  metadata?: unknown;
  line_items?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExpectedPrice(
  lineItemsValue: unknown,
  expectedPriceId: string,
): boolean {
  if (!isRecord(lineItemsValue) || !Array.isArray(lineItemsValue.data)) {
    return false;
  }
  return lineItemsValue.data.some((item: unknown) => {
    if (!isRecord(item) || !isRecord(item.price)) {
      return false;
    }
    const price: StripePriceSummary = item.price;
    return price.id === expectedPriceId;
  });
}

function isStripeSession(value: unknown): value is StripeSession {
  return isRecord(value);
}

export async function onRequestPost({
  request,
  env,
}: PagesContext): Promise<Response> {
  if (!isSameOrigin(request)) {
    return jsonResponse(
      { error: "This request must come from the CaseKit site.", code: "ORIGIN_REJECTED" },
      403,
    );
  }
  if (!hasPaymentConfiguration(env) || !env.DRAFTS_KV) {
    return jsonResponse(
      { error: "Payment and draft recovery are not configured.", code: "SERVICE_NOT_CONFIGURED" },
      503,
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.response;
  }
  if (
    !isRecord(body.value) ||
    !isCheckoutSessionId(body.value.sessionId) ||
    !isDraftId(body.value.draftId)
  ) {
    return jsonResponse(
      { error: "The checkout reference is invalid. Return to the app and retry.", code: "INVALID_CHECKOUT_REFERENCE" },
      400,
    );
  }

  const { sessionId, draftId } = body.value;
  let sessionValue: unknown;
  try {
    const stripeUrl = new URL(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`,
    );
    stripeUrl.searchParams.set("expand[]", "line_items.data.price");
    const stripeResponse = await fetch(stripeUrl, {
      headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
      signal: AbortSignal.timeout(8_000),
    });
    if (!stripeResponse.ok) {
      console.error("Stripe Checkout Session verification failed", stripeResponse.status);
      return jsonResponse(
        { error: "Stripe could not verify this payment. Please retry shortly.", code: "PAYMENT_VERIFY_FAILED" },
        502,
      );
    }
    sessionValue = await stripeResponse.json();
  } catch (error) {
    console.error("Stripe payment verification request failed", error);
    return jsonResponse(
      { error: "Payment verification could not reach Stripe. Please retry shortly.", code: "STRIPE_UNAVAILABLE" },
      502,
    );
  }

  if (!isStripeSession(sessionValue)) {
    console.error("Stripe returned an invalid Checkout Session payload");
    return jsonResponse(
      { error: "Stripe returned an invalid payment response. Please retry.", code: "PAYMENT_RESPONSE_INVALID" },
      502,
    );
  }

  const metadata = sessionValue.metadata;
  if (sessionValue.payment_status !== "paid") {
    return jsonResponse(
      { error: "Stripe has not confirmed payment for this checkout yet.", code: "PAYMENT_NOT_COMPLETE" },
      402,
    );
  }
  const hasExpectedSubtotal =
    sessionValue.amount_subtotal === 1200 && sessionValue.currency === "usd";
  if (
    sessionValue.id !== sessionId ||
    sessionValue.mode !== "payment" ||
    !isRecord(metadata) ||
    metadata.draft_id !== draftId ||
    (!hasExpectedPrice(sessionValue.line_items, env.STRIPE_PRICE_ID) &&
      !hasExpectedSubtotal) ||
    typeof sessionValue.amount_total !== "number" ||
    sessionValue.amount_total < 1200 ||
    sessionValue.currency !== "usd"
  ) {
    return jsonResponse(
      { error: "This checkout does not match the expected $12 case packet.", code: "CHECKOUT_MISMATCH" },
      403,
    );
  }

  let storedDraft: string | null;
  try {
    storedDraft = await env.DRAFTS_KV.get(draftId);
  } catch {
    console.error("Temporary draft retrieval failed");
    return jsonResponse(
      { error: "Payment is confirmed, but the saved case could not be loaded. Retry in a moment.", code: "DRAFT_TEMPORARILY_UNAVAILABLE" },
      503,
    );
  }

  if (storedDraft === null) {
    return jsonResponse(
      {
        error: "Payment is confirmed, but the draft is not available yet. Retry shortly; drafts expire after 24 hours.",
        code: "DRAFT_TEMPORARILY_UNAVAILABLE",
      },
      503,
    );
  }

  let draftValue: unknown;
  try {
    draftValue = JSON.parse(storedDraft) as unknown;
  } catch {
    console.error("Stored case draft could not be parsed");
    return jsonResponse(
      { error: "The saved case could not be read. Please contact the site owner.", code: "DRAFT_INVALID" },
      500,
    );
  }
  if (!isValidDraft(draftValue)) {
    console.error("Stored case draft failed validation");
    return jsonResponse(
      { error: "The saved case could not be validated. Please contact the site owner.", code: "DRAFT_INVALID" },
      500,
    );
  }

  return jsonResponse({ paid: true, draft: draftValue });
}
