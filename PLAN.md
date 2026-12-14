# Chargeback Packet Builder — Build Plan

## Approved scope

A $12 one-time Shopify chargeback packet builder. Merchants enter only case facts and evidence references; the app produces a reason-specific, editable response narrative draft and evidence checklist for Fraudulent, Product Not Received, or Product Unacceptable / Not as Described disputes. It does not submit disputes, provide legal advice, or guarantee outcomes.

## Architecture

- React + TypeScript + Vite, responsive CSS, client-generated PDF.
- Cloudflare Pages static assets and two Pages Functions: combined draft-save/checkout creation and paid-session verification.
- Stripe Checkout one-time price; verify the paid session and configured price server-side. The checkout function validates and stores the draft before creating Stripe Checkout, so the client cannot charge against an arbitrary draft ID.
- Cloudflare KV binding `DRAFTS_KV` stores the validated draft under a random ID for 24 hours. That ID alone is passed in the return URL and Stripe Session metadata so another browser can recover the draft.
- Browser local storage supports editing; never trust a client-side paid flag. Do not collect full card numbers/security codes or upload evidence files.

## Checklist

- [x] Confirm workspace is empty and record approved scope.
- [x] Scaffold the React/Vite/TypeScript project and document configuration in `.env.example`.
- [x] Build responsive case entry, factual reason-specific narratives, evidence checklists, preview, and PDF download.
- [x] Add size-limited 24-hour KV draft persistence, Stripe Checkout, and paid-session/price verification with clear recovery errors.
- [x] Add focused tests and run type-check, lint, and production build; fix all failures.
- [x] Write `LAUNCH.md` with account setup, configuration, deployment, and first three distribution actions.

## Constraints and operations

- No user accounts, relational database, AI API, subscription, or webhook engine.
- Disclose that checkout drafts are temporarily stored by Cloudflare for up to 24 hours; use no-store/no-referrer on sensitive responses and never log draft IDs or PII.
- KV is eventually consistent across locations, potentially taking 60 seconds or more. Show a retry state after payment instead of an empty success.
- Use only non-interactive CLI/package-manager commands. Do not leave a dev server running.
- Deploy only if credentials are provided; otherwise deliver verified code and explicit launch instructions without claiming a deployment.
