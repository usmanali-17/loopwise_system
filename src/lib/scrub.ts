import type { ErrorEvent } from "@sentry/nextjs";

const SECRET_PATH = /\/(card|u|invite|r)\/[^/?#\s]+/g;
/** Removes personal data and one-time tokens from an error report before it leaves the server or browser. */
export function scrub(event: ErrorEvent): ErrorEvent {
  if (event.request) event.request = { method: event.request.method, url: event.request.url?.split("?")[0]?.replace(SECRET_PATH, "/$1/[hidden]") };
  delete event.user;
  delete event.breadcrumbs;
  if (event.transaction) event.transaction = event.transaction.replace(SECRET_PATH, "/$1/[hidden]");
  return event;
}
