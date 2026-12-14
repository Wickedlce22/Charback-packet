import { EVIDENCE_CHECKLISTS } from "./narratives";
import {
  DISPUTE_REASONS,
  type PacketDraft,
} from "./types";

const TEXT_LIMITS: Record<keyof Omit<PacketDraft, "reason" | "checkedEvidenceIds">, number> = {
  orderId: 120,
  productName: 200,
  orderDate: 10,
  transactionSignals: 3000,
  fulfillmentDetails: 3000,
  trackingReference: 1000,
  listingDescription: 3000,
  customerMessages: 3000,
  policyDetails: 3000,
  resolutionDetails: 3000,
};

const DRAFT_KEYS = [
  ...Object.keys(TEXT_LIMITS),
  "reason",
  "checkedEvidenceIds",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateDraft(value: unknown): string[] {
  if (!isRecord(value)) {
    return ["The case data is invalid. Reload the page and try again."];
  }

  const errors: string[] = [];
  const hasOnlyKnownKeys = Object.keys(value).every((key) =>
    (DRAFT_KEYS as readonly string[]).includes(key),
  );
  if (!hasOnlyKnownKeys) {
    errors.push("The case contains unsupported fields. Reload the page and try again.");
  }

  for (const [field, limit] of Object.entries(TEXT_LIMITS)) {
    const fieldValue = value[field];
    if (typeof fieldValue !== "string") {
      errors.push("The case data is incomplete. Reload the page and try again.");
      continue;
    }
    if (fieldValue.length > limit) {
      errors.push(`${field} exceeds its ${limit}-character limit.`);
    }
  }

  if (typeof value.orderId === "string" && !value.orderId.trim()) {
    errors.push("Add the order number or case reference.");
  }
  if (typeof value.productName === "string" && !value.productName.trim()) {
    errors.push("Add the product or service name.");
  }
  if (
    typeof value.orderDate === "string" &&
    value.orderDate.length > 0 &&
    !isValidDate(value.orderDate)
  ) {
    errors.push("Enter a valid order date.");
  }
  if (
    typeof value.reason !== "string" ||
    !DISPUTE_REASONS.some((reason) => reason === value.reason)
  ) {
    errors.push("Choose one of the supported dispute reasons.");
  }

  if (!Array.isArray(value.checkedEvidenceIds) || value.checkedEvidenceIds.length > 20) {
    errors.push("The selected evidence checklist is invalid.");
  } else if (typeof value.reason === "string") {
    const allowedIds = new Set(
      EVIDENCE_CHECKLISTS[
        DISPUTE_REASONS.find((reason) => reason === value.reason) ?? "fraudulent"
      ].map((item) => item.id),
    );
    if (
      value.checkedEvidenceIds.some(
        (id) => typeof id !== "string" || !allowedIds.has(id),
      )
    ) {
      errors.push("The selected evidence checklist contains an invalid item.");
    }
  }

  return errors;
}

export function isPacketDraft(value: unknown): value is PacketDraft {
  return validateDraft(value).length === 0;
}
