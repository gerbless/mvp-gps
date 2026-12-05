type AuthFailure = { name?: string; status?: number };

// Failures that say nothing about the data the person sent: network, rate limit or server.
export function isServiceFailure({ name, status = 0 }: AuthFailure) {
  return (
    name === "AuthRetryableFetchError" ||
    name === "AuthUnknownError" ||
    status === 429 ||
    status >= 500
  );
}
