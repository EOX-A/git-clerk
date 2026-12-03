/**
 * Translate a Git broker request failure into a concise, actionable error
 * message based on custom broker error codes and HTTP status codes.
 *
 * @param {{ code?: string, status?: number }} error - Error thrown during session list or detail loading.
 * @returns {string} User-facing explanation suitable for banners and retry states.
 */
export default function sessionError(error) {
  // Distinguish broker configuration problems from authentication, rate-limit, and missing-resource HTTP statuses.
  if (error.code === "BROKER_REPO_UNAVAILABLE")
    return "The Git broker could not load the repository. Check the broker URL, version, and repository configuration.";

  if (error.status === 401)
    return "Your workspace session expired. Sign in again and retry.";

  if (error.status === 403 || error.status === 429) {
    return "The Git broker denied the request or reached a rate limit. Check access and retry later.";
  }

  if (error.status === 404)
    return "The repository or session is unavailable to this account.";

  return "Could not load sessions from the Git broker. Check the connection and retry.";
}
