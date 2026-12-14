import { describe, expect, it } from "vitest";
import { buildNarrative, EVIDENCE_CHECKLISTS } from "./narratives";
import { EMPTY_DRAFT, type PacketDraft } from "./types";
import { isPacketDraft, validateDraft } from "./validation";

function validDraft(overrides: Partial<PacketDraft> = {}): PacketDraft {
  return {
    ...EMPTY_DRAFT,
    orderId: "1042",
    productName: "Canvas tote",
    ...overrides,
  };
}

describe("case draft validation", () => {
  it("accepts a complete minimum case", () => {
    expect(isPacketDraft(validDraft())).toBe(true);
  });

  it("requires an order reference and product", () => {
    expect(validateDraft({ ...EMPTY_DRAFT })).toContain(
      "Add the order number or case reference.",
    );
    expect(validateDraft({ ...EMPTY_DRAFT })).toContain(
      "Add the product or service name.",
    );
  });

  it("rejects evidence checklist items from another dispute reason", () => {
    const invalid = validDraft({
      checkedEvidenceIds: ["notreceived-tracking"],
    });
    expect(validateDraft(invalid)).toContain(
      "The selected evidence checklist contains an invalid item.",
    );
  });
});

describe("reason-specific packet content", () => {
  it("does not claim delivery when no fulfillment fact was entered", () => {
    const draft = validDraft({ reason: "product_not_received" });
    const narrative = buildNarrative(draft);

    expect(narrative).toContain("[Add shipping and tracking details, if available]");
    expect(narrative).not.toContain("Shipping & delivery timeline:");
    expect(narrative).not.toContain("Carrier & tracking number:");
    expect(narrative).not.toMatch(/was delivered|delivery was confirmed/i);
    expect(EVIDENCE_CHECKLISTS.product_not_received).toHaveLength(6);
  });

  it("uses the tracking number without leaving a gap for a blank timeline", () => {
    const draft = validDraft({
      reason: "product_not_received",
      transactionSignals: "This should be cleared on reason change.",
      trackingReference: "Carrier reference 123",
    });
    const narrative = buildNarrative(draft);

    expect(narrative).toContain("Carrier & tracking number: Carrier reference 123");
    expect(narrative).not.toContain("[Add shipping and tracking details, if available]");
    expect(narrative).not.toContain("Shipping & delivery timeline:");
    expect(narrative).not.toContain("This should be cleared");
    expect(EVIDENCE_CHECKLISTS.fraudulent.length).toBeGreaterThan(0);
    expect(EVIDENCE_CHECKLISTS.product_unacceptable.length).toBeGreaterThan(0);
  });

  it("uses the timeline without leaving a gap for a blank tracking number", () => {
    const draft = validDraft({
      reason: "product_not_received",
      fulfillmentDetails: "Shipped Nov 25 and last scanned Nov 29.",
    });
    const narrative = buildNarrative(draft);

    expect(narrative).toContain(
      "Shipping & delivery timeline: Shipped Nov 25 and last scanned Nov 29.",
    );
    expect(narrative).not.toContain("[Add shipping and tracking details, if available]");
    expect(narrative).not.toContain("Carrier & tracking number:");
  });
});
