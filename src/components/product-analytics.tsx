"use client";
import { usePathname } from "next/navigation";
import { useEffect } from "react";

const KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
/** Card, enrollment, invite and unsubscribe pages belong to customers and carry secrets in the URL. They are never tracked. */
const PRIVATE = /^\/(card|e|u|invite|reset-password)(\/|$)/;

export function ProductAnalytics() {
  const path = usePathname();
  useEffect(() => {
    if (!KEY || PRIVATE.test(path)) return;
    void import("posthog-js").then(({ default: posthog }) => {
      if (!posthog.__loaded) posthog.init(KEY, { api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://eu.i.posthog.com", autocapture: false, capture_pageview: false, disable_session_recording: true, person_profiles: "identified_only" });
      // Record ids are removed so analytics never holds customer or business identifiers.
      posthog.capture("$pageview", { $current_url: window.location.origin + path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id") });
    });
  }, [path]);
  return null;
}
