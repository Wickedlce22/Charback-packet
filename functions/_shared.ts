import { validateDraft } from "../src/lib/validation";
export { validateDraft } from "../src/lib/validation";

export interface KvBinding {
  get(key: string): Promise<string | null>;
  put(
    key: string,
    value: string,
    options: { expirationTtl: number },
  ): Promise<void>;
}

export interface Env {
  STRIPE_SECRET_KEY: string;
  STRIPE_PRICE_ID: string;
  DRAFTS_KV: KvBinding;
}

export interface PagesContext {
  request: Request;
  env: Env;
}

export function jsonResponse(
  body: unknown,
  status = 200,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function readJsonBody(
  request: Request,
): Promise<{ ok: true; value: unknown } | { ok: false; response: Response }> {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return {
      ok: false,
      response: jsonResponse(
        { error: "Send the case as JSON.", code: "UNSUPPORTED_CONTENT_TYPE" },
        415,
      ),
    };
  }

  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > 32_000) {
    return {
      ok: false,
      response: jsonResponse(
        { error: "The request is too large. Shorten the case notes and retry.", code: "REQUEST_TOO_LARGE" },
        413,
      ),
    };
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error: "The request body could not be read. Please retry.", code: "BODY_READ_FAILED" },
        400,
      ),
    };
  }

  if (new TextEncoder().encode(text).byteLength > 32_000) {
    return {
      ok: false,
      response: jsonResponse(
        { error: "The request is too large. Shorten the case notes and retry.", code: "REQUEST_TOO_LARGE" },
        413,
      ),
    };
  }

  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { error: "The request is not valid JSON. Please retry.", code: "INVALID_JSON" },
        400,
      ),
    };
  }
}

export function isDraftId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

export function isCheckoutSessionId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^cs_(test|live)_[A-Za-z0-9]+$/.test(value)
  );
}

export function isValidDraft(value: unknown): boolean {
  return validateDraft(value).length === 0;
}

export function hasPaymentConfiguration(env: Env): boolean {
  return (
    typeof env.STRIPE_SECRET_KEY === "string" &&
    env.STRIPE_SECRET_KEY.startsWith("sk_") &&
    typeof env.STRIPE_PRICE_ID === "string" &&
    env.STRIPE_PRICE_ID.startsWith("price_")
  );
}
