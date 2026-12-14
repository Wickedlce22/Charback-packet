export const DISPUTE_REASONS = [
  "fraudulent",
  "product_not_received",
  "product_unacceptable",
] as const;

export type DisputeReason = (typeof DISPUTE_REASONS)[number];

export interface EvidenceItem {
  id: string;
  label: string;
  note: string;
}

export interface PacketDraft {
  orderId: string;
  productName: string;
  orderDate: string;
  reason: DisputeReason;
  transactionSignals: string;
  fulfillmentDetails: string;
  trackingReference: string;
  listingDescription: string;
  customerMessages: string;
  policyDetails: string;
  resolutionDetails: string;
  checkedEvidenceIds: string[];
}

export const EMPTY_DRAFT: PacketDraft = {
  orderId: "",
  productName: "",
  orderDate: "",
  reason: "fraudulent",
  transactionSignals: "",
  fulfillmentDetails: "",
  trackingReference: "",
  listingDescription: "",
  customerMessages: "",
  policyDetails: "",
  resolutionDetails: "",
  checkedEvidenceIds: [],
};

export const REASON_LABELS: Record<DisputeReason, string> = {
  fraudulent: "Fraudulent",
  product_not_received: "Product Not Received",
  product_unacceptable: "Product Unacceptable / Not as Described",
};
