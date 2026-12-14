import {
  hasPaymentConfiguration,
  isSameOrigin,
  jsonResponse,
  readJsonBody,
  validateDraft,
  type PagesContext,
} from "../_shared";

interface StripePrice {
  id?: unknown;
  active?: unknown;
  currency?: unknown;
  unit_amount?: unknown;
  type?: unknown;
}

interface StripeCheckoutSession {
  id?: unknown;
  url?: unknown;
}

function isStripePrice(value: unknown): value is StripePrice {
  return typeof value === "object" && value !== null;
}

function isCheckoutSession(value: unknown): value is StripeCheckoutSession {
  return typeof value === "object" && value !== null;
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
  if (!hasPaymentConfiguration(env)) {
    return jsonResponse(
      { error: "Checkout is not configured. Please contact the site owner.", code: "PAYMENT_NOT_CONFIGURED" },
      503,
    );
  }
  if (!env.DRAFTS_KV) {
    return jsonResponse(
      { error: "Draft recovery is not configured. Please contact the site owner.", code: "STORAGE_NOT_CONFIGURED" },
      503,
    );
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return body.response;
  }
  const validationErrors = validateDraft(body.value);
  if (validationErrors.length > 0) {
    return jsonResponse(
      { error: validationErrors[0], code: "INVALID_DRAFT" },
      400,
    );
  }

  try {
    const priceResponse = await fetch(
      `https://api.stripe.com/v1/prices/${encodeURIComponent(env.STRIPE_PRICE_ID)}`,
      {
        headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!priceResponse.ok) {
      console.error("Stripe price validation failed", priceResponse.status);
      return jsonResponse(
        { error: "The configured one-time price could not be verified.", code: "PRICE_UNAVAILABLE" },
        503,
      );
    }

    const priceValue: unknown = await priceResponse.json();
    if (
      !isStripePrice(priceValue) ||
      priceValue.id !== env.STRIPE_PRICE_ID ||
      priceValue.active !== true ||
      priceValue.currency !== "usd" ||
      priceValue.unit_amount !== 1200 ||
      priceValue.type !== "one_time"
    ) {
      console.error("Stripe price does not match the $12 USD one-time product");
      return jsonResponse(
        { error: "The configured price must be an active one-time USD $12 price.", code: "PRICE_MISMATCH" },
        503,
      );
    }

    const draftId = crypto.randomUUID();
    try {
      await env.DRAFTS_KV.put(draftId, JSON.stringify(body.value), {
        expirationTtl: 86_400,
      });
    } catch (error) {
      console.error("Temporary draft storage failed", error);
      return jsonResponse(
        { error: "The case could not be saved for checkout. Please retry.", code: "DRAFT_SAVE_FAILED" },
        503,
      );
    }

    const siteOrigin = new URL(request.url).origin;
    const parameters = new URLSearchParams();
    parameters.set("mode", "payment");
    parameters.set("line_items[0][price]", env.STRIPE_PRICE_ID);
    parameters.set("line_items[0][quantity]", "1");
    parameters.set("metadata[draft_id]", draftId);
    parameters.set(
      "success_url",
      `${siteOrigin}/?checkout=success&draft_id=${encodeURIComponent(draftId)}&session_id={CHECKOUT_SESSION_ID}`,
    );
    parameters.set("cancel_url", `${siteOrigin}/?checkout=cancelled`);

    const checkoutResponse = await fetch(
      "https://api.stripe.com/v1/checkout/sessions",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: parameters,
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!checkoutResponse.ok) {
      console.error("Stripe Checkout Session creation failed", checkoutResponse.status);
      return jsonResponse(
        { error: "Stripe could not start checkout. Please try again.", code: "CHECKOUT_CREATE_FAILED" },
        502,
      );
    }

    const sessionValue: unknown = await checkoutResponse.json();
    if (
      !isCheckoutSession(sessionValue) ||
      typeof sessionValue.id !== "string" ||
      !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionValue.id) ||
      typeof sessionValue.url !== "string"
    ) {
      console.error("Stripe returned an invalid Checkout Session response");
      return jsonResponse(
        { error: "Stripe returned an invalid checkout response. Please try again.", code: "CHECKOUT_RESPONSE_INVALID" },
        502,
      );
    }

    const checkoutUrl = new URL(sessionValue.url);
    if (checkoutUrl.origin !== "https://checkout.stripe.com") {
      console.error("Stripe returned an unexpected Checkout URL origin");
      return jsonResponse(
        { error: "Stripe returned an unsafe checkout URL. Please try again.", code: "CHECKOUT_URL_INVALID" },
        502,
      );
    }

    return jsonResponse({
      draftId,
      sessionId: sessionValue.id,
      url: checkoutUrl.toString(),
    });
  } catch (error) {
    console.error("Stripe Checkout request failed", error);
    return jsonResponse(
      { error: "Checkout could not reach Stripe. Please try again.", code: "STRIPE_UNAVAILABLE" },
      502,
    );
  }
}
