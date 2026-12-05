type AuthFailure = { name?: string; status?: number };

// Failures that say nothing about the data the person sent: network, timeout, concurrent
// requests, rate limit or server.
export function isServiceFailure({ name, status = 0 }: AuthFailure) {
  return (
    name === "AuthRetryableFetchError" ||
    name === "AuthUnknownError" ||
    status === 408 ||
    status === 409 ||
    status === 429 ||
    status >= 500
  );
}

// Only an explicit answer about the session ends it. A busy or misconfigured service does not.
export function isRejection(error: AuthFailure & { code?: string }) {
  return error.name === "AuthSessionMissingError" || (!!error.code && !isServiceFailure(error));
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
