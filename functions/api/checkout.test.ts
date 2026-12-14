import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DRAFT } from "../../src/lib/types";
import type { PagesContext } from "../_shared";
import { onRequestPost } from "./checkout";

function context(
  fetchMock: ReturnType<typeof vi.fn<typeof fetch>>,
  putDraft: PagesContext["env"]["DRAFTS_KV"]["put"] = async () => undefined,
): PagesContext {
  vi.stubGlobal("fetch", fetchMock);
  return {
    request: new Request("https://casekit.example/api/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://casekit.example",
      },
      body: JSON.stringify({
        ...EMPTY_DRAFT,
        orderId: "1042",
        productName: "Canvas tote",
      }),
    }),
    env: {
      STRIPE_SECRET_KEY: "sk_test_example",
      STRIPE_PRICE_ID: "price_casekit",
      DRAFTS_KV: {
        get: async () => null,
        put: putDraft,
      },
    },
  };
}

function priceResponse(unitAmount: number): Response {
  return new Response(JSON.stringify({
    id: "price_casekit",
    active: true,
    currency: "usd",
    unit_amount: unitAmount,
    type: "one_time",
  }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Stripe checkout", () => {
  it("creates checkout only for the active $12 USD one-time price", async () => {
    let storedKey = "";
    let storedValue = "";
    let expirationTtl = 0;
    const fetchMock = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(priceResponse(1200))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        id: "cs_test_123456789",
        url: "https://checkout.stripe.com/c/pay/cs_test_123456789",
      }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }));

    const response = await onRequestPost(context(
      fetchMock,
      async (key, value, options) => {
        storedKey = key;
        storedValue = value;
        expirationTtl = options.expirationTtl;
      },
    ));
    const result: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      sessionId: "cs_test_123456789",
      url: "https://checkout.stripe.com/c/pay/cs_test_123456789",
      draftId: storedKey,
    });
    expect(storedKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(JSON.parse(storedValue)).toMatchObject({
      orderId: "1042",
      productName: "Canvas tote",
    });
    expect(expirationTtl).toBe(86_400);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const checkoutRequest = fetchMock.mock.calls[1];
    const parameters = new URLSearchParams(String(checkoutRequest[1]?.body));
    expect(parameters.get("metadata[draft_id]")).toBe(storedKey);
    expect(parameters.get("success_url")).toContain(`draft_id=${storedKey}`);
  });

  it("does not create a checkout session for a price with the wrong amount", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(priceResponse(100));
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let draftWrites = 0;

    const response = await onRequestPost(context(fetchMock, async () => {
      draftWrites += 1;
    }));
    const result: unknown = await response.json();

    expect(response.status).toBe(503);
    expect(result).toMatchObject({ code: "PRICE_MISMATCH" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(draftWrites).toBe(0);
    expect(errorLog).toHaveBeenCalledOnce();
  });
});
