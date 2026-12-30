# Deployment

Intended for Vercel, a managed PostgreSQL such as Neon, Resend and Cloudflare R2. This setup has **not been deployed yet**. The production build has been run and tested locally.

## Steps

1. **Database.** Create a PostgreSQL database near your users, turn on automatic backups, and test a restore once.
2. **Email.** Verify your sending domain in Resend, and add the webhook described in [ENVIRONMENT.md](ENVIRONMENT.md).
3. **Storage.** Create a private R2 bucket and an API token limited to it.
4. **Hosting.** Import the repository in Vercel, set the variables for Production, and choose a function region next to the database. `vercel.json` schedules the job runner every minute. **That needs a paid Vercel plan**, because the free one allows daily runs only. Any other scheduler works too: call `/api/jobs/run` each minute with `Authorization: Bearer <CRON_SECRET>`.
5. **Migrate.** Run `DATABASE_URL=<production> npm run db:setup` from a trusted machine or CI. The other required variables must be set as well. Repeat it before each release that changes the schema.
6. **First administrator.** Register at `/register`, confirm the email, stop before creating a business, then run `npm run admin:grant -- you@your-domain` with production variables.
7. **Settings.** In `/admin/settings`, enter contact details, company name and governing law. In `/admin/plans`, set prices. In `/admin/operations`, run **Check now**.
8. **Monitoring.** Point an uptime monitor at `/api/health`. It fails if the database is down or jobs run late. Set the Sentry variables.

Do not run `db:seed`, and do not set `ALLOW_LOCAL_DRIVERS`.

**Self-hosting** also works: `npm run build`, `npm start` and `npm run worker` as three steps, behind an https proxy that overwrites `X-Forwarded-For`.

## Check after each release

Register a test business, scan its QR code with a phone, stamp the card from a second phone, redeem a reward, and send yourself a campaign.

**Rollback:** promote the previous deployment. Schema changes should be additive, so that older code still runs.

## What is needed before launch

| Item | Needed for | Who |
|---|---|---|
| Domain, hosting and database accounts | Anything public | Owner |
| Resend account and verified domain | Email confirmation, invitations, email campaigns | Owner |
| R2 bucket | Logo uploads | Owner |
| Apple Developer account and pass certificate | Apple Wallet | Owner |
| Google Wallet issuer approval | Google Wallet | Owner |
| Meta business verification and approved templates | WhatsApp | Owner |
| Twilio account and sender registration | SMS | Owner |
| Final prices | Pricing page, which now says "Contact us for a price" | Owner |
| Legal review of `/privacy` and `/terms` | Collecting real customer data | Lawyer |
| Two-factor authentication for administrators | Recommended before real customer data | Developer |

Loopwise works without the wallet, WhatsApp and SMS items. Those features stay hidden or marked as not connected.
