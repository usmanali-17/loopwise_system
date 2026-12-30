# Environment variables

Copy `.env.example` to `.env.local` for development. In production, store them in the hosting provider's encrypted settings. Only names that start with `NEXT_PUBLIC_` reach the browser, and none of those are secret.

## Required

| Variable | Value |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. On serverless hosting, use the pooled address |
| `APP_URL` | Public address without a trailing slash, such as `https://loopwise.example`. It is used in QR codes, emails and wallet cards, so changing it later breaks printed codes unless the old domain redirects |
| `BETTER_AUTH_SECRET` | `openssl rand -hex 32`. Changing it signs everyone out |
| `APP_SECRET` | `openssl rand -hex 32`. Signs check-in, unsubscribe and wallet tokens. **Changing it breaks unsubscribe links and Apple Wallet updates already in use** |
| `CRON_SECRET` | `openssl rand -hex 32`. Protects the job endpoint |

## Email

| Variable | Value |
|---|---|
| `EMAIL_PROVIDER` | `resend` in production. `file` writes to `.data/mail` and is ignored in production |
| `EMAIL_FROM` | `Loopwise <hello@your-domain>`, on a domain verified in Resend |
| `RESEND_API_KEY` | API key |
| `RESEND_WEBHOOK_SECRET` | From the webhook for `<APP_URL>/api/webhooks/resend`, with the delivered, bounced, failed and complained events |

Without email, accounts cannot be confirmed, and owners cannot invite people or send campaigns.

## File storage (logos)

`STORAGE_DRIVER=r2` with `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET`. The bucket stays private. `local` is for development.

## Wallets

See [WALLET_INTEGRATION.md](WALLET_INTEGRATION.md) for how to get each value.

| Variable | Value |
|---|---|
| `APPLE_PASS_TYPE_ID`, `APPLE_TEAM_ID` | Identifiers from Apple Developer |
| `APPLE_PASS_CERT_BASE64`, `APPLE_PASS_KEY_BASE64` | Pass certificate and private key in PEM format, base64 encoded |
| `APPLE_PASS_KEY_PASSPHRASE` | Only for an encrypted key |
| `APPLE_WWDR_CERT_BASE64` | Apple's intermediate certificate, PEM, base64 encoded |
| `GOOGLE_WALLET_ISSUER_ID` | Issuer ID from the Google Pay and Wallet Console |
| `GOOGLE_WALLET_SERVICE_ACCOUNT_BASE64` | Service account JSON file, base64 encoded |

## WhatsApp and SMS

`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN` (a permanent system user token), `WHATSAPP_APP_SECRET` and `WHATSAPP_VERIFY_TOKEN` (any random text, entered again in Meta's webhook form for `<APP_URL>/api/webhooks/whatsapp`).

Meta must approve each message template. Loopwise sends templates in language `en` with two body placeholders: `{{1}}` is the customer's first name and `{{2}}` is the message text with its link.

`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM`, which is a number or an approved sender ID. Check Pakistan's sender registration rules with Twilio first.

## Monitoring

| Variable | Value |
|---|---|
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Error reports from server and browser. Personal data and tokens are removed first |
| `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST` | Page statistics. Customer pages are never tracked |

`NEXT_PUBLIC_` values are fixed when the application is built.

## Tests only

`ALLOW_LOCAL_DRIVERS=true` lets a production build use file email and local storage, and turns off sign-in rate limits. **Never set it on a real deployment.** `TEST_ADMIN_URL` and `E2E_DATABASE_SERVER` point the tests at another PostgreSQL server.
