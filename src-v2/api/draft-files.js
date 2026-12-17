/**
 * Create a standardized draft-save validation Error tagged with `code: "DRAFT_SAVE"`.
 *
 * @param {string} message - Human-readable validation error explanation.
 * @returns {Error & { code: "DRAFT_SAVE" }} Tagged Error instance.
 */
const fail = (message) =>
  Object.assign(new Error(message), { code: "DRAFT_SAVE" });

/**
 * Extract and validate the `[path, content]` entries from a prepared publish
 * bundle, enforcing non-empty repository-relative paths without path traversal.
 *
 * @param {{ staged_files?: Record<string, any> }} bundle - Prepared chat draft bundle containing `staged_files`.
 * @returns {Array<[string, any]>} Validated `[path, content]` entries preserving verbatim paths; throws a `DRAFT_SAVE` Error on invalid shape or path.
 */
export function checkDraftFiles(bundle) {
  const files = bundle.staged_files;
  if (!files || typeof files !== "object" || Array.isArray(files))
    throw fail("The response did not include a file map to publish.");

  const entries = Object.entries(files);
  if (!entries.length) throw fail("The response contains no files to publish.");

  for (const [path] of entries) {
    // Only enforce repository-relative addressing. Content and naming rules
    // belong to the backend; spaces, Unicode and nested directories are valid.
    if (
      path.includes("\0") ||
      path.includes("\\") ||
      path.split("/").some((part) => !part || part === "." || part === "..")
    )
      throw fail(
        `Use a repository-relative file path without traversal segments: ${JSON.stringify(path)}.`,
      );
  }

  return entries;
}

/**
 * Use the same text representation for editor suggestions and broker writes.
 * @param {object} bundle - Prepared chat draft.
 * @returns {Record<string, string>} Validated paths and serialized file contents.
 */
export function serializeDraftFiles(bundle) {
  return Object.fromEntries(
    checkDraftFiles(bundle).map(([path, content]) => [
      path,
      typeof content === "string"
        ? content
        : JSON.stringify(content, null, 2) + "\n",
    ]),
  );
}
