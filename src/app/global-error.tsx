"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return <html lang="en"><body style={{ fontFamily: "system-ui, sans-serif", padding: "15vh 24px", maxWidth: 480, margin: "auto" }}><h1>Something went wrong</h1><p>We have been told about it. Please try again.</p><button type="button" onClick={reset} style={{ padding: "12px 20px", fontSize: 16 }}>Try again</button></body></html>;
}
