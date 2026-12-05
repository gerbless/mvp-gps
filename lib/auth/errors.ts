type AuthFailure = { name?: string; status?: number };

// Failures that say nothing about the data the person sent: network, rate limit or server.
function isServiceFailure({ name, status = 0 }: AuthFailure) {
  return (
    name === "AuthRetryableFetchError" ||
    name === "AuthUnknownError" ||
    status === 429 ||
    status >= 500
  );
}

// Without this the server keeps no trace of an outage. Only the operation, error name and
// status are logged: messages may carry personal data.
export function logAuthFailure(operation: string, { name, status }: AuthFailure) {
  console.error("Auth service failure", { operation, name, status });
}

export function reportServiceFailure(operation: string, error: AuthFailure) {
  const failed = isServiceFailure(error);
  if (failed) {
    logAuthFailure(operation, error);
  }
  return failed;
}
