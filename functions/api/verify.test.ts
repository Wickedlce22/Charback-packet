import { afterEach, describe, expect, it, vi } from "vitest";
import { EMPTY_DRAFT } from "../../src/lib/types";
import type { PagesContext } from "../_shared";
import { onRequestPost } from "./verify";

const draftId = "7566a785-ce34-4d65-ab7e-d4cb83812b76";
const sessionId = "cs_test_123456789";

function context(
  paymentStatus: string,
  metadataDraftId = draftId,
): { context: PagesContext; reads: number[] } {
  const reads = [0];
  const session = {
    id: sessionId,
    mode: "payment",
    payment_status: paymentStatus,
    amount_total: 1200,
    currency: "usd",
    metadata: { draft_id: metadataDraftId },
    line_items: {
      data: [
        {
          price: {
            id: "price_casekit",
            currency: "usd",
            unit_amount: 1200,
          },
        },
      ],
    },
  };
  const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify(session), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  return {
    reads,
    context: {
      request: new Request("https://casekit.example/api/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://casekit.example",
        },
        body: JSON.stringify({ sessionId, draftId }),
      }),
      env: {
        STRIPE_SECRET_KEY: "sk_test_example",
        STRIPE_PRICE_ID: "price_casekit",
        DRAFTS_KV: {
          get: async () => {
            reads[0] += 1;
            return JSON.stringify({
              ...EMPTY_DRAFT,
              orderId: "1042",
              productName: "Canvas tote",
            });
          },
          put: async () => undefined,
        },
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("paid packet recovery", () => {
  it("returns the stored case only after a matching paid session is confirmed", async () => {
    const setup = context("paid");

    const response = await onRequestPost(setup.context);
    const result: unknown = await response.json();

    expect(response.status).toBe(200);
    expect(result).toMatchObject({
      paid: true,
      draft: { orderId: "1042", productName: "Canvas tote" },
    });
    expect(setup.reads[0]).toBe(1);
  });

  it("never reads the draft for an unpaid session", async () => {
    const setup = context("unpaid");

    const response = await onRequestPost(setup.context);
    const result: unknown = await response.json();

    expect(response.status).toBe(402);
    expect(result).toMatchObject({ code: "PAYMENT_NOT_COMPLETE" });
    expect(setup.reads[0]).toBe(0);
  });

  it("never reads a draft when Stripe metadata does not match the return URL", async () => {
    const setup = context("paid", "11111111-1111-4111-8111-111111111111");

    const response = await onRequestPost(setup.context);

    expect(response.status).toBe(403);
    expect(setup.reads[0]).toBe(0);
  });

  it("returns an explicit retry response when a paid draft is not yet visible in KV", async () => {
    const setup = context("paid");
    setup.context.env.DRAFTS_KV.get = async () => null;

    const response = await onRequestPost(setup.context);
    const result: unknown = await response.json();

    expect(response.status).toBe(503);
    expect(result).toMatchObject({ code: "DRAFT_TEMPORARILY_UNAVAILABLE" });
  });
});
