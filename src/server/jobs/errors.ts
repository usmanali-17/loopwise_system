/** Throw this to stop retrying at once, e.g. when the provider rejected the request itself. */
export class PermanentJobError extends Error {}
