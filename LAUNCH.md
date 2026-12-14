# CaseKit Launch Guide

## What this product does

CaseKit creates a $12 one-time response-draft PDF and a reason-specific evidence checklist for one chargeback case. It does not connect to Shopify, submit a response, verify evidence, provide legal/banking advice, or guarantee a dispute outcome. Merchants must review every statement and submit the final response through their payment processor.

## 1. Create the free accounts

1. **GitHub:** create a free account and a repository for this project. Push the project folder to that repository using your preferred Git client.
2. **Cloudflare:** create a free account and connect the GitHub repository under **Workers & Pages → Create application → Pages → Connect to Git**. Use `npm run --yes build` as the build command and `dist` as the build output directory. The free `*.pages.dev` address is enough to launch; a custom domain is optional.
3. **Stripe:** create an account, then create one product named “CaseKit chargeback response packet” with a **one-time USD $12.00** price. Use test mode until the flow has been tested.

## 2. Configure Stripe and Cloudflare

1. In Stripe Dashboard, open **Developers → API keys** and copy the **test secret key**. From the product's price details, copy the Price ID (starts with `price_`).
2. For local testing, copy `.dev.vars.example` to `.dev.vars` and replace both sample values:
   - `STRIPE_SECRET_KEY=sk_test_...`
   - `STRIPE_PRICE_ID=price_...`
   `.dev.vars` is gitignored; do not commit or paste secrets into client-side `VITE_` variables.
3. In Cloudflare, create a **Workers KV** namespace named for CaseKit. Copy its namespace ID and replace the example ID in `wrangler.toml` under the `DRAFTS_KV` binding.
4. In the Pages project's **Settings → Variables and Secrets**, add `STRIPE_PRICE_ID` as a variable and `STRIPE_SECRET_KEY` as a secret for both Preview and Production. For local Pages Functions, use `.dev.vars.example` as described above.
5. Redeploy after configuring the `DRAFTS_KV` binding and Stripe values. Cloudflare Pages Functions require the binding to be present in the deployed environment.

The client never receives the Stripe secret. Checkout is created server-side, uses the configured Price ID, and is verified against the paid Checkout Session and the expected $12 USD price before the draft is returned.

## 3. Test before taking live payments

1. Install Node.js LTS, then run `npm install --yes --no-audit --no-fund`.
2. Run `npm run --yes typecheck`, `npm run --yes lint`, `npm run --yes test`, and `npm run --yes build`.
3. For local Pages Functions testing, build once and run `npm run --yes pages:dev`. Wrangler uses a local KV namespace for this command; stop the dev server when finished. Do not test a real card in Stripe test mode.
4. On the local or Preview deployment, enter a sample case and verify that checkout shows the expected $12 test-mode product. Use Stripe's documented test card (for example `4242 4242 4242 4242`, a future expiry, and any CVC) in test mode.
5. Confirm the success return restores the case, the PDF downloads, the PDF contains the selected reason's checklist, and an unpaid/cancelled or mismatched checkout does not unlock the PDF.
6. Check that the generated PDF contains no unsupported claims. Review Cloudflare Pages Function settings and Stripe's test dashboard for errors.

## 4. Switch to production

1. Create the matching **live-mode** one-time USD $12 price in Stripe.
2. Set the public business name, customer-support email, and refund details in Stripe. Publish a privacy notice explaining browser storage and the 24-hour Cloudflare KV draft retention; add any terms/refund disclosures required for your business and jurisdiction.
3. Replace Preview/Production variables with the live `STRIPE_PRICE_ID` and live `STRIPE_SECRET_KEY` in Cloudflare. Keep the secret in Cloudflare's secret field only.
4. Trigger a fresh Pages deployment and confirm `DRAFTS_KV` remains bound in the Production environment.
5. Make one real purchase yourself and confirm the receipt and PDF. Stripe's standard US domestic card pricing is currently 2.9% + $0.30 per successful card transaction; rates vary by country and payment method.

## Privacy and retention

Drafts remain in the browser's local storage until the merchant clears them. Starting checkout sends the validated draft JSON to Cloudflare KV under a random opaque ID with a 24-hour TTL, allowing recovery in a different browser after Stripe redirects. Only the ID is included in the return URL and Stripe metadata; draft contents and evidence files are not sent to Stripe. Do not enter full payment card numbers or security codes. Use **Clear saved case** on shared devices.

Cloudflare KV is eventually consistent: a fresh write may take 60 seconds or more to appear in another location. The success flow offers a retry instead of displaying an empty packet. Free Workers KV currently allows 100,000 reads/day, 1,000 writes/day, and 1 GB of storage per account and namespace; the free Workers plan also allows 100,000 dynamic requests/day and 10 ms CPU per invocation. Cloudflare Pages Free allows 500 builds/month (one concurrent build), 20,000 files, and 25 MiB per asset; static asset requests are free and unlimited. See [Pages limits](https://developers.cloudflare.com/pages/platform/limits/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [KV limits](https://developers.cloudflare.com/kv/platform/limits/), and [KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/).

Cloudflare Workers Paid starts at $5/month and includes 10 million dynamic requests/month under Standard pricing. Consider it if dynamic requests approach 100,000/day or the Free CPU ceiling; for this product, also monitor the separate KV free read/write quotas and paid operation pricing. One $12 sale covers the $5 base fee before payment processing, tax, and any KV overages. There is no monthly Stripe Payments fee on standard pay-as-you-go pricing, but transaction fees still apply.

## First three $0 distribution actions

1. Search **Shopify Community** for current threads about chargeback responses. Give a genuinely useful answer and offer the free checklist/sample only when community rules permit it.
2. Read the current promotion rules for **r/shopify** and **r/ecommerce**. If allowed, post one concrete, non-promotional example explaining how to organize evidence for a specific dispute reason; disclose that CaseKit is your product.
3. Find merchants who have publicly asked about chargebacks in Shopify-focused Facebook groups or public business posts. Contact up to 30 individually with context and a sample; do not scrape, bulk-message, or imply Shopify affiliation. Track replies and purchases, then interview interested non-buyers before adding features.

Two $12 US domestic card sales are approximately $22.70 after standard Stripe card fees, before tax/refunds. Ten paying customers is an outreach target, not a forecast.
