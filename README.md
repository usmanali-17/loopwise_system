# Loopwise

Digital loyalty for local businesses: stamp cards on the customer's phone, verified check-in at the counter, customer segments, campaigns and analytics. One Next.js application and one PostgreSQL database serve four experiences.

| Who | Where |
|---|---|
| Public website | `/` |
| Business owner and managers | `/app` |
| Counter staff | `/check-in` |
| Customer | `/e/<program code>` to join, `/card/<token>` for the card. No app, no password |
| Loopwise administrators | `/admin` |

## Run it locally

Needs Node 22 or newer and Docker.

```bash
npm install
cp .env.example .env.local          # then fill the three secrets: openssl rand -hex 32
docker compose up -d                # PostgreSQL 18 on 127.0.0.1:5433
npm run db:setup                    # migrations, roles, permissions, plans
npm run db:seed                     # optional sample cafe with 260 customers
npm run dev                         # http://localhost:3000
npm run worker                      # second terminal: scheduled campaigns, automations, expiry
```

The seed prints its sign-in addresses and password. It refuses to run in production or against a database on another machine. Emails are written to `.data/mail` instead of being sent.

## Commands

| Command | Does |
|---|---|
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm test` | Unit and integration tests. Creates throwaway databases on the local PostgreSQL |
| `npm run build && npm run test:e2e` | Browser tests against the production build, on port 3100 with their own database. First time: `npx playwright install chromium` |
| `npm run db:generate` | New migration after editing `src/server/db/schema.ts` |
| `npm run admin:grant -- someone@example.com` | Makes a registered, confirmed account a platform administrator |

## Documentation

[Architecture](ARCHITECTURE.md) · [Database](DATABASE.md) · [API](API.md) · [Environment variables](ENVIRONMENT.md) · [Deployment and launch blockers](DEPLOYMENT.md) · [Wallets](WALLET_INTEGRATION.md) · [Security](SECURITY.md)
