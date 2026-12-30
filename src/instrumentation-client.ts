import * as Sentry from "@sentry/nextjs";
import { scrub } from "./lib/scrub";

if (process.env.NEXT_PUBLIC_SENTRY_DSN) Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN, tracesSampleRate: 0, beforeSend: scrub, beforeBreadcrumb: () => null });
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
