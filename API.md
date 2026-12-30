# API

The interface uses server actions, which are private to the application and can change with any release. These HTTP endpoints are the stable ones.

## Signed in

| Endpoint | Permission | Result |
|---|---|---|
| `POST/GET /api/auth/*` | none | Better Auth: sign up, sign in, sign out, verify, reset |
| `GET /api/exports/customers` | `customers.export` | CSV, with the same filters as the customer list |
| `GET /api/exports/{daily,programs,branches,staff,campaigns}` | `analytics.export` | CSV for `range=today\|7d\|30d\|90d\|custom` with `from` and `to` |

Exports also need a plan that includes them. Cells that a spreadsheet could run as a formula are neutralised.

## Customer links

| Endpoint | Result |
|---|---|
| `GET /card/<token>/apple` | Signed `.pkpass`. 404 until Apple Wallet is configured |
| `GET /card/<token>/google` | Redirect to Google's save page. 404 until Google Wallet is configured |
| `GET /r/<token>` | Records a click, then redirects to the campaign link |
| `POST /u/<token>/post` | One-click unsubscribe (RFC 8058) |
| `GET /api/files/<key>` | Business logo |

## Providers

| Endpoint | Caller | Verified by |
|---|---|---|
| `POST /api/webhooks/resend` | Resend | Svix signature with `RESEND_WEBHOOK_SECRET` |
| `GET, POST /api/webhooks/whatsapp` | Meta | Verify token, then `X-Hub-Signature-256` |
| `POST /api/webhooks/twilio` | Twilio | `X-Twilio-Signature` |
| `/api/wallet/apple/v1/*` | Apple devices | `ApplePass` token per pass |
| `GET /api/wallet/strip/*`, `/api/wallet/mark/*` | Google | Signed image URLs for the stamp picture |

## Operations

| Endpoint | Result |
|---|---|
| `GET /api/jobs/run` | Needs `Authorization: Bearer <CRON_SECRET>`. Runs due jobs and returns `{succeeded, failed}` |
| `GET /api/health` | 200 when the database answers and jobs are on time, otherwise 503. Use it for uptime monitoring |

Errors use 400 (input), 401 or 403 (access), 404 (missing or another tenant's), 409 (conflict) and 429 (too many attempts).
