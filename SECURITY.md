# Security

## Controls

| Area | What is in place |
|---|---|
| Tenants | Business, role, permissions and branches are read from the database on every request. Tests try to cross tenants through services, pages and exports |
| Accounts | Passwords of 10 characters or more, hashed with scrypt. Email confirmation, single-use reset links, sessions that can be revoked, sign-in rate limits |
| Stamps and rewards | Only a signed-in team member can add them. The server checks branch, wait time, daily limit and stamp maximum. Unusual volume by one person is flagged to the owner |
| Customer links | 192-bit random tokens. Never indexed, never tracked, and not leaked to other sites. Entering a known phone number does not reveal the existing card |
| Input | Every action is validated with Zod. Uploaded logos are decoded and saved again as PNG |
| Webhooks | Signature checked over the raw body, and replays are ignored |
| Browser | Content Security Policy, HSTS, no framing, HttpOnly SameSite cookies |
| Administrators | A database role that no form can set. The panel answers 404 to everyone else. Support access is read-only, lasts one hour, needs a reason, and appears in the business's own log |
| Secrets | Environment variables only. The database stores no provider credentials. Error reports are cleaned of tokens and personal data |
| Audit | Stamps, corrections, redemptions, exports, access changes and admin actions, with person and time |

## Privacy

Marketing consent is optional, unticked by default, and recorded per channel with its wording. Customers can change it, unsubscribe with one tap, or ask to be deleted, all without an account. Erasure removes personal details for good.

## Known limits

- **No two-factor authentication yet.** Add it for platform administrators before real customer data is held. Better Auth has a plugin.
- The Content Security Policy allows inline scripts, because prerendered Next.js pages need them.
- Tenant separation is enforced in the application, not by PostgreSQL row-level security.
- Rate limits trust `X-Forwarded-For`. Vercel sets it safely. Behind another proxy, make sure it is overwritten.
- `npm audit` reports a moderate issue in an old `esbuild` used by `drizzle-kit`. It affects a development server that Loopwise does not run, and it is not part of the deployed application.
- There has been no independent penetration test, and a lawyer has not reviewed the privacy policy and terms.

## If something goes wrong

Suspend a business or disable a user in `/admin`: both take effect at once. Rotate a leaked key at the provider first, then in the environment, and redeploy. Read the notes on `APP_SECRET` in [ENVIRONMENT.md](ENVIRONMENT.md) before changing it.
