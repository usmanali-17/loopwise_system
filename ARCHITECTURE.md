# Architecture

One Next.js 16 application (App Router, React 19, TypeScript, Tailwind 4) on PostgreSQL through Drizzle. There is no second backend, queue server or cache to run.

## Layout

| Path | Contents |
|---|---|
| `src/app/(site)` | Public website. Prerendered, refreshed every 5 minutes and when an administrator changes plans or contact details |
| `src/app/app`, `src/app/check-in`, `src/app/admin` | Merchant dashboard, staff screen, admin panel |
| `src/app/e`, `card`, `u`, `r`, `invite` | Customer sign-up, card, unsubscribe, tracked link, team invitation |
| `src/app/actions` | Server actions: every change made from a form or button |
| `src/app/api` | Exports, webhooks, wallet web services, job runner, health |
| `src/server` | Business logic. `services/` has one file per area. `tenant.ts` holds tenancy rules without Next.js; `access.ts` binds them to a request |
| `src/lib` | Code shared by server and browser: domain rules, formatting, validation |
| `src/content` | Website copy and guides |

## Decisions

**Tenancy.** `requirePage` and `requireApi` build a `TenantCtx` from the session: business, role, permissions, branches and plan. Services take that context and filter by its `businessId`. An ID from the browser is never trusted without that filter. A record of another tenant gives "not found".

**Stamps are a ledger.** `stamp_transactions` is append-only and `current_stamps` always equals its sum. Looking up a card returns a check-in token that is signed and lasts 5 minutes. Its nonce is the idempotency key, so a double tap or retry adds one stamp. The membership row is locked while a visit is recorded.

**A reward is redeemed once.** `reward_redemptions.reward_id` is unique, so the database refuses a second redemption even if the code were wrong.

**Jobs live in PostgreSQL.** A change and the work it causes are written in the same transaction, so neither exists without the other. Runners claim jobs with `SKIP LOCKED`, retry with growing delays, and mark a job failed after its last attempt. Jobs start right after a response is sent. A scheduler that calls `/api/jobs/run` every minute is the safety net and drives scheduled work.

**Messages.** `createMessages` is the only way to message customers. It checks consent, address and monthly allowance per person, and consent is checked again just before sending. "Sent" means a provider accepted the message. "Delivered" is set only by a verified provider webhook. SMS and WhatsApp messages with an unclear outcome are not retried, to avoid sending twice.

**Attribution.** "Came back" counts customers with a verified visit within 7 days of a message. The interface says this is not proof of cause.

**Segments** run as SQL for lists and as JavaScript for one customer. A test keeps both in agreement.

**Integrations appear only when configured.** Without credentials the wallet buttons are not shown, a channel cannot be sent to, and the website says "being connected".

**Plans, not usage.** Plans limit branches, programs, team, customers and campaign messages. Nothing counts stamps or scans for billing. Over the customer limit, enrollment still works and the owner is told. Payment is out of scope; `subscriptions.provider` is where an adapter would attach.

**No shared data cache.** Nearly every page belongs to one tenant, so stale or crossed cache entries are not worth the risk.

## Not built, on purpose

Native customer app, payments, tracking across businesses, location marketing and AI recommendations.
