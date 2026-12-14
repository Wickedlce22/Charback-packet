import { buildNarrative, EVIDENCE_CHECKLISTS } from "./narratives";
import { REASON_LABELS, type PacketDraft } from "./types";
import type { jsPDF } from "jspdf";

function safeFilenamePart(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "case";
}

export async function createPacketPdf(draft: PacketDraft): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const document = new jsPDF({ format: "letter", unit: "pt" });
  const pageWidth = document.internal.pageSize.getWidth();
  const pageHeight = document.internal.pageSize.getHeight();
  const margin = 52;
  const usableWidth = pageWidth - margin * 2;
  const lineHeight = 16;
  let cursorY = margin;

  function ensureSpace(height: number): void {
    if (cursorY + height > pageHeight - margin) {
      document.addPage();
      cursorY = margin;
    }
  }

  function addText(
    text: string,
    options: { size?: number; bold?: boolean; color?: [number, number, number] } = {},
  ): void {
    const size = options.size ?? 10;
    document.setFont("helvetica", options.bold ? "bold" : "normal");
    document.setFontSize(size);
    document.setTextColor(...(options.color ?? [35, 44, 58]));
    const lines = document.splitTextToSize(text, usableWidth) as string[];
    ensureSpace(lines.length * lineHeight + 4);
    document.text(lines, margin, cursorY);
    cursorY += lines.length * lineHeight + 4;
  }

  function addSection(title: string): void {
    cursorY += 12;
    ensureSpace(32);
    addText(title, { size: 12, bold: true, color: [23, 69, 71] });
  }

  addText("CASEKIT  /  DISPUTE RESPONSE PACKET", {
    size: 9,
    bold: true,
    color: [23, 69, 71],
  });
  addText("Response draft and evidence checklist", { size: 21, bold: true });
  addText("DRAFT FOR MERCHANT REVIEW - verify every statement before submission.", {
    size: 9,
    color: [119, 88, 42],
  });

  addSection("CASE SUMMARY");
  addText(`Dispute reason: ${REASON_LABELS[draft.reason]}`);
  addText(`Order reference: ${draft.orderId}`);
  addText(`Product or service: ${draft.productName}`);
  if (draft.orderDate) {
    addText(`Order date: ${draft.orderDate}`);
  }

  addSection("RESPONSE NARRATIVE - REVIEW AND EDIT");
  for (const paragraph of buildNarrative(draft).split("\n")) {
    if (paragraph) {
      addText(paragraph);
    } else {
      cursorY += 8;
    }
  }

  addSection("EVIDENCE CHECKLIST");
  for (const item of EVIDENCE_CHECKLISTS[draft.reason]) {
    const isChecked = draft.checkedEvidenceIds.includes(item.id);
    addText(`${isChecked ? "[x]" : "[ ]"} ${item.label} - ${item.note}`);
  }

  addSection("MERCHANT-PROVIDED CASE NOTES");
  const noteFields: Array<[string, string]> = [
    ["Transaction or identity signals", draft.transactionSignals],
    ["Shipping & delivery timeline", draft.fulfillmentDetails],
    ["Carrier & tracking number", draft.trackingReference],
    ["Product listing description", draft.listingDescription],
    ["Customer messages", draft.customerMessages],
    ["Disclosed policies", draft.policyDetails],
    ["Resolution details", draft.resolutionDetails],
  ];
  const providedFields = noteFields.filter(([, value]) => value.trim());
  if (providedFields.length === 0) {
    addText("No additional case notes were supplied.");
  } else {
    for (const [label, value] of providedFields) {
      addText(`${label}: ${value}`);
    }
  }

  addSection("IMPORTANT");
  addText(
    "This tool organizes information supplied by the merchant. It does not verify evidence, submit a response, provide legal or banking advice, or guarantee an outcome. Attach original supporting records and remove any statement you cannot substantiate.",
    { size: 9 },
  );
  addText(
    "Do not include full payment card numbers or security codes. Redact personal information that is not needed for this dispute.",
    { size: 9 },
  );

  return document;
}

export async function downloadPacket(draft: PacketDraft): Promise<void> {
  const document = await createPacketPdf(draft);
  document.save(`casekit-${safeFilenamePart(draft.orderId)}.pdf`);
}
