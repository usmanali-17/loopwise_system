/** An error whose message is safe and useful to show to the person who triggered it. */
export class AppError extends Error {
  constructor(message: string, readonly code: "invalid" | "forbidden" | "not_found" | "conflict" | "limit" | "rate_limited" | "unavailable" = "invalid") {
    super(message);
    this.name = "AppError";
  }
}
