import * as Sentry from "@sentry/nextjs";

/** Personal data stays out of error reports: no request bodies, cookies or query strings, and secret-bearing paths are cut. */
export async function register() {
  if (!process.env.SENTRY_DSN) return;
  Sentry.init({ dsn: process.env.SENTRY_DSN, environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV, tracesSampleRate: 0, beforeSend: (await import("./lib/scrub")).scrub });
}
export const onRequestError = Sentry.captureRequestError;
