import { isPacketDraft } from "./validation";
import { EMPTY_DRAFT, type PacketDraft } from "./types";

const DRAFT_STORAGE_KEY = "casekit:draft:v1";
const RECEIPT_STORAGE_KEY = "casekit:receipt:v1";
const MAX_RECEIPT_AGE_MS = 24 * 60 * 60 * 1000;

export interface CheckoutReceipt {
  sessionId: string;
  draftId: string;
  savedAt: number;
}

export interface StorageRead<T> {
  value: T | null;
  error: string | null;
}

export function readSavedDraft(): StorageRead<PacketDraft> {
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) {
      return { value: null, error: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPacketDraft(parsed)) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return {
        value: null,
        error: "The saved draft could not be read, so a blank form is ready.",
      };
    }
    return { value: parsed, error: null };
  } catch {
    return {
      value: null,
      error: "Browser storage is unavailable. You can still fill in this case for now.",
    };
  }
}

export function saveDraft(draft: PacketDraft): string | null {
  try {
    if (JSON.stringify(draft) === JSON.stringify(EMPTY_DRAFT)) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }
    window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    return null;
  } catch {
    return "This browser could not save the draft locally. Keep this tab open until you finish.";
  }
}

export function readReceipt(): StorageRead<CheckoutReceipt> {
  try {
    const raw = window.localStorage.getItem(RECEIPT_STORAGE_KEY);
    if (!raw) {
      return { value: null, error: null };
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !("sessionId" in parsed) ||
      typeof parsed.sessionId !== "string" ||
      !/^cs_(test|live)_[A-Za-z0-9]+$/.test(parsed.sessionId) ||
      !("draftId" in parsed) ||
      typeof parsed.draftId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(parsed.draftId) ||
      !("savedAt" in parsed) ||
      typeof parsed.savedAt !== "number" ||
      Date.now() - parsed.savedAt > MAX_RECEIPT_AGE_MS
    ) {
      window.localStorage.removeItem(RECEIPT_STORAGE_KEY);
      return { value: null, error: null };
    }
    return {
      value: {
        sessionId: parsed.sessionId,
        draftId: parsed.draftId,
        savedAt: parsed.savedAt,
      },
      error: null,
    };
  } catch {
    return {
      value: null,
      error: "Saved checkout details could not be read from this browser.",
    };
  }
}

export function saveReceipt(receipt: CheckoutReceipt): string | null {
  try {
    window.localStorage.setItem(RECEIPT_STORAGE_KEY, JSON.stringify(receipt));
    return null;
  } catch {
    return "Payment was verified, but this browser could not save recovery details.";
  }
}

export function clearSavedReceipt(): string | null {
  try {
    window.localStorage.removeItem(RECEIPT_STORAGE_KEY);
    return null;
  } catch {
    return "This browser could not clear checkout recovery details.";
  }
}

export function clearSavedCase(): string | null {
  try {
    window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    window.localStorage.removeItem(RECEIPT_STORAGE_KEY);
    return null;
  } catch {
    return "This browser could not clear its saved data. Clear site storage in browser settings.";
  }
}
