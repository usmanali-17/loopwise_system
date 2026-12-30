"use client";
import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { Button } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return <div className="py-20 text-center"><h1 className="text-xl font-bold">This page could not be loaded</h1><p className="mt-2 text-soft">Your data is safe. Try again, and contact us if it keeps happening.{error.digest && ` Reference: ${error.digest}`}</p><Button className="mt-6" onClick={reset}>Try again</Button></div>;
}
