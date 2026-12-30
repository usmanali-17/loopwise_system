# Database

PostgreSQL 16 or newer. `src/server/db/schema.ts` is the source of truth, and `drizzle/` holds the SQL migrations. There are 44 tables.

## Tables

**Identity:** `users`, `sessions`, `accounts`, `verifications`, `auth_rate_limits`. Better Auth tables. `users.platform_role` marks a platform administrator and cannot be set from any request.

**Tenants and access:** `businesses`, `roles`, `permissions`, `role_permissions`, `business_members`, `member_permission_overrides`, `branches`, `member_branches`, `invitations`, `onboarding_drafts`. A member has one role, optional permission overrides, and assigned branches. Invitations store a hash of the token.

**Plans:** `subscription_plans`, `subscriptions`. `price_amount` is null until an administrator publishes a price. A subscription can override single limits.

**Customers:** `customers`, `customer_consents`, `customer_notes`. Phone and email are unique within a business. Consents are append-only and the newest row per channel is the current choice. `visit_count` and the visit dates are derived and updated in the same transaction as the visit.

**Loyalty:** `loyalty_programs`, `program_branches`, `loyalty_memberships`, `visits`, `stamp_transactions`, `rewards`, `reward_redemptions`. `card_token` opens the customer's own card. `member_code` is what the QR holds, and it is useless without a staff session. A reward copies its title when earned, so later edits do not change it.

**Wallets:** `wallet_passes`, `apple_device_registrations`. `synced_version` against `loyalty_memberships.version` shows whether a wallet card is up to date.

**Marketing:** `segments`, `campaigns`, `campaign_audiences`, `automations`, `automation_executions`, `campaign_messages`, `campaign_events`. `campaign_audiences.exclusion` records why someone was left out. `campaign_events.provider_event_id` is unique, so a replayed webhook does nothing.

**Platform:** `audit_logs`, `notifications`, `integration_settings`, `platform_settings`, `background_jobs`, `rate_limits`, `leads`, `support_sessions`. `integration_settings` holds the last check result only, never credentials.

## Rules the database enforces

- One membership per customer and program, one redemption per reward, one message per customer and campaign.
- One visit per check-in token: unique `(business_id, idempotency_key)`.
- Stamp balances cannot be negative. Programs need 1 to 30 stamps.
- Every tenant table has a `business_id` foreign key and an index that starts with it.

## Migrations

```bash
npm run db:generate   # writes SQL to drizzle/ after a schema change: read it before you commit
npm run db:setup      # applies pending migrations, then refreshes roles, permissions and missing plans
```

`db:setup` is safe to repeat and never overwrites plans that administrators have edited. Run it before new code goes live. To avoid downtime, add columns first and remove old ones in a later release. There are no down migrations: restore a backup or write a forward fix.

## Retention

The daily job removes finished jobs after 14 days, failed jobs and notifications after 90 days, and expired sessions and counters. Erasing a customer removes the name, contact details, notes and message texts. It keeps the consent history and visits without a name, so totals stay right.

