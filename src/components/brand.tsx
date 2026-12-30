import { cn } from "@/lib/format";

/** Two interlocked rings: a visit, and the return visit. */
export const Mark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 40 26" aria-hidden className={cn("h-6 w-auto", className)}>
    <circle cx="13" cy="13" r="9.5" fill="none" stroke="currentColor" strokeWidth="5" />
    <path d="M27 3.5a9.5 9.5 0 1 1-8.700 5.700" fill="none" stroke="var(--color-mango)" strokeWidth="5" />
  </svg>
);
export const Logo = ({ className }: { className?: string }) => <span className={cn("inline-flex items-center gap-2.5", className)}><Mark /><span className="display text-[19px]">Loopwise</span></span>;
