import type { DisputeReason, EvidenceItem, PacketDraft } from "./types";

export const EVIDENCE_CHECKLISTS: Record<DisputeReason, EvidenceItem[]> = {
  fraudulent: [
    {
      id: "fraud-order-record",
      label: "Order record and item details",
      note: "Include the order confirmation or order summary.",
    },
    {
      id: "fraud-authorization",
      label: "Available authorization or verification results",
      note: "Only include results already in your records; never add a card number or security code.",
    },
    {
      id: "fraud-account-match",
      label: "Relevant customer or account match",
      note: "Use only signals you can substantiate, such as a prior order or account history.",
    },
    {
      id: "fraud-fulfillment",
      label: "Fulfillment or delivery record",
      note: "Include shipping, pickup, or service completion evidence if applicable.",
    },
    {
      id: "fraud-communications",
      label: "Relevant customer communications",
      note: "Attach messages that relate to authorization or receipt of the order.",
    },
  ],
  product_not_received: [
    {
      id: "notreceived-order",
      label: "Order confirmation and item details",
      note: "Identify the order and the item or service in dispute.",
    },
    {
      id: "notreceived-timeline",
      label: "Fulfillment timeline",
      note: "Show the dates the order was processed, shipped, or made available.",
    },
    {
      id: "notreceived-tracking",
      label: "Carrier tracking history",
      note: "Include the carrier's original tracking record, if available.",
    },
    {
      id: "notreceived-delivery",
      label: "Delivery or pickup confirmation",
      note: "Attach confirmation only if the carrier or your records support it.",
    },
    {
      id: "notreceived-destination",
      label: "Destination match",
      note: "Show a redacted match to the order destination; avoid sharing unnecessary personal data.",
    },
    {
      id: "notreceived-policy",
      label: "Shipping terms and relevant customer messages",
      note: "Use the terms shown at checkout and messages about delivery.",
    },
  ],
  product_unacceptable: [
    {
      id: "unacceptable-listing",
      label: "Product listing as shown at purchase",
      note: "Include the relevant description, specifications, or images from the sale.",
    },
    {
      id: "unacceptable-order",
      label: "Order confirmation and item details",
      note: "Identify the item and options purchased.",
    },
    {
      id: "unacceptable-condition",
      label: "Relevant product or packaging condition evidence",
      note: "Attach photos or inspection records only if available and relevant.",
    },
    {
      id: "unacceptable-policy",
      label: "Return, refund, or replacement policy",
      note: "Use the policy that was disclosed at the time of purchase.",
    },
    {
      id: "unacceptable-complaint",
      label: "Customer complaint and resolution communications",
      note: "Include the customer's concern and your response.",
    },
    {
      id: "unacceptable-return",
      label: "Return, refund, or replacement records",
      note: "Include proof only if a return, refund, or replacement actually occurred.",
    },
  ],
};

function supplied(label: string, value: string, missingPrompt: string): string {
  const cleanValue = value.trim();
  return cleanValue ? `${label}: ${cleanValue}` : `[${missingPrompt}]`;
}

function suppliedShippingDetails(
  draft: PacketDraft,
  missingPrompt: string,
): string[] {
  const details: string[] = [];
  if (draft.fulfillmentDetails.trim()) {
    details.push(
      `Shipping & delivery timeline: ${draft.fulfillmentDetails.trim()}`,
    );
  }
  if (draft.trackingReference.trim()) {
    details.push(`Carrier & tracking number: ${draft.trackingReference.trim()}`);
  }
  return details.length > 0 ? details : [`[${missingPrompt}]`];
}

export function buildNarrative(draft: PacketDraft): string {
  const orderDate = draft.orderDate
    ? ` placed on ${draft.orderDate}`
    : "";
  const caseReference = `Order ${draft.orderId} for ${draft.productName}${orderDate}.`;

  const linesByReason: Record<DisputeReason, string[]> = {
    fraudulent: [
      "To address the fraudulent transaction claim, review the following merchant-provided details against the original records:",
      caseReference,
      supplied(
        "Transaction or identity signals supplied",
        draft.transactionSignals,
        "Add verifiable authorization or account-match signals, if available",
      ),
      ...suppliedShippingDetails(
        draft,
        "Add shipping or delivery details, if relevant",
      ),
      supplied(
        "Customer communication supplied",
        draft.customerMessages,
        "Add relevant customer communication, if available",
      ),
    ],
    product_not_received: [
      "To address the product-not-received claim, review the following order and fulfillment information supplied for this case:",
      caseReference,
      ...suppliedShippingDetails(
        draft,
        "Add shipping and tracking details, if available",
      ),
      supplied(
        "Customer communication supplied",
        draft.customerMessages,
        "Add relevant delivery-related communication, if available",
      ),
      supplied(
        "Shipping terms supplied",
        draft.policyDetails,
        "Add the shipping terms shown at purchase, if relevant",
      ),
    ],
    product_unacceptable: [
      "To address the product-condition or description claim, compare the following merchant-provided information with the original listing and case records:",
      caseReference,
      supplied(
        "Product description supplied",
        draft.listingDescription,
        "Add the product description shown at purchase",
      ),
      supplied(
        "Customer communication supplied",
        draft.customerMessages,
        "Add the customer's concern or related communication, if available",
      ),
      supplied(
        "Policy supplied",
        draft.policyDetails,
        "Add the relevant return or refund policy shown at purchase",
      ),
      supplied(
        "Resolution details supplied",
        draft.resolutionDetails,
        "Add any return, refund, or replacement details, if applicable",
      ),
    ],
  };

  return [
    ...linesByReason[draft.reason],
    "",
    "Please consider the matching records attached to this response. Verify every detail against the original evidence, remove any unsupported statement, and submit only information that is accurate for this case.",
  ].join("\n");
}
