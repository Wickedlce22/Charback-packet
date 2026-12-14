import { describe, expect, it } from "vitest";
import { createPacketPdf } from "./packet";
import { EMPTY_DRAFT } from "./types";

describe("packet PDF generation", () => {
  it("creates a valid PDF containing the selected response content", async () => {
    const pdf = await createPacketPdf({
      ...EMPTY_DRAFT,
      orderId: "DEMO-1042",
      productName: "Canvas tote",
      reason: "product_not_received",
      trackingReference: "Carrier reference 123",
    });
    const content = pdf.output("arraybuffer");
    const pdfText = new TextDecoder().decode(new Uint8Array(content));

    expect(pdfText.startsWith("%PDF-")).toBe(true);
    expect(pdfText).toContain("Response draft and evidence checklist");
    expect(pdfText).toContain("Tracking reference supplied");
    expect(pdfText).toContain("(EVIDENCE CHECKLIST)");
  });
});
