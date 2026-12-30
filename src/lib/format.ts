import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));
export const num = (n: number | null | undefined, locale = "en") => (n == null ? "–" : new Intl.NumberFormat(locale).format(n));
/** null means "nothing to divide by", which is shown as a dash and never as 0%. */
export const pct = (n: number | null | undefined) => (n == null ? "–" : `${(n * 100).toFixed(n > 0 && n < 0.1 ? 1 : 0)}%`);
export const fmtDate = (d: Date | string | null | undefined, tz: string) =>
  d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: tz }).format(new Date(d)) : "–";
export const fmtDateTime = (d: Date | string | null | undefined, tz: string) =>
  d ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: tz }).format(new Date(d)) : "–";
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const memberCodeDisplay = (c: string) => `${c.slice(0, 5)}-${c.slice(5)}`;
export const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
export const withinDays = (d: Date | null | undefined, days: number) => !!d && d.getTime() - Date.now() < days * 86_400_000;
