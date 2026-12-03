/**
 * Fetch the list of changed files for a PR session from the Git broker and flag
 * whether the response is truncated compared to `session.changedFiles`.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - PR session providing `number` and `changedFiles`.
 * @param {AbortSignal} [signal] - Optional signal to abort the request.
 * @returns {Promise<{ files: Array<{ path: string, previousPath: string | null, status: string, additions: number, deletions: number }>, incomplete: boolean }>} Normalized changed-file entries and pagination completeness flag.
 */
export async function sessionFiles(context, session, signal) {
  const result = await context.request(`/pulls/${session.number}/files`, {
    signal,
  });

  const files = result.files.map((file) => ({
    path: file.filename,
    previousPath: file.previous_filename || null,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
  }));

  // The broker does not paginate changed files across all providers; detect partial lists against the PR count.
  return { files, incomplete: files.length < session.changedFiles };
}

/**
 * List a single directory level on the session's head commit or branch,
 * normalizing provider directory types to `"folder"` and sorting folders first.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - PR session providing `headSha` and `branch`.
 * @param {string} [path=""] - Repository-relative directory path to list (empty string for root).
 * @param {AbortSignal} [signal] - Optional signal to abort the tree request.
 * @returns {Promise<Array<Object & { type: string, name: string }>>} Sorted directory entries with folders preceding files alphabetically.
 */
export async function branchDirectory(context, session, path = "", signal) {
  const result = await context.request("/tree", {
    query: { path, ref: session.headSha || session.branch },
    signal,
  });

  // Normalize provider-specific tree types ("dir", "tree", "folder") and sort folders above files.
  return result.entries
    .map((entry) => ({
      ...entry,
      type: ["dir", "tree", "folder"].includes(entry.type)
        ? "folder"
        : entry.type,
    }))
    .sort(
      (a, b) =>
        Number(b.type === "folder") - Number(a.type === "folder") ||
        a.name.localeCompare(b.name),
    );
}
