import * as Sentry from "@sentry/nextjs";

export function reportError(error: unknown, extra?: Record<string, unknown>) {
  console.error(error instanceof Error ? (error.stack ?? error.message) : error);
  Sentry.captureException(error, extra ? { extra } : undefined);
}
