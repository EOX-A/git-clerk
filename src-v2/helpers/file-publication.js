/**
 * Compute the standard 40-character lowercase hexadecimal Git SHA-1 blob hash
 * (`blob <byte-length>\0<utf8-bytes>`) for a text string using Web Crypto.
 *
 * @param {string} text - UTF-8 file text content to hash.
 * @returns {Promise<string>} Lowercase 40-character hex SHA-1 Git blob digest.
 */
// Git hashes the UTF-8 blob header and contents, not just the text itself.
export async function gitBlobSha(text) {
  const content = new TextEncoder().encode(text);
  const header = new TextEncoder().encode(`blob ${content.length}\0`);
  const bytes = new Uint8Array(header.length + content.length);
  bytes.set(header);
  bytes.set(content, header.length);

  const digest = await crypto.subtle.digest("SHA-1", bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

/**
 * Look up a confirmed published file snapshot for `path` only when the
 * publication matches the active session's PR number, repository, branch, and head commit SHA.
 *
 * @param {{ session?: Object, documents?: Record<string, Object> } | null | undefined} publication - Latest confirmed chat publication record.
 * @param {Object} session - Currently active session descriptor to verify against.
 * @param {string} path - Repository-relative file path to retrieve.
 * @returns {Object | null} Verified published file descriptor (`{ text, sha, ... }`), or `null` if mismatched or absent.
 */
// Only reuse confirmed contents for this exact repository, session and commit.
export function publishedFile(publication, session, path) {
  const saved = publication?.session;
  if (
    !saved ||
    saved.number !== session.number ||
    saved.headOwner !== session.headOwner ||
    saved.headRepo !== session.headRepo ||
    saved.branch !== session.branch ||
    saved.headSha !== session.headSha
  )
    return null;

  return publication.documents?.[path] || null;
}

/**
 * Update an already-loaded, clean open workspace document in place with newly
 * published file contents and blob SHA without re-fetching or resetting its editor mode.
 *
 * @param {Object | null | undefined} doc - Reactive open document state in the file workspace.
 * @param {{ text: string, sha?: string } | null | undefined} file - Confirmed published file content and blob SHA.
 * @param {string} headSha - Verified session head commit SHA produced by the publication.
 * @returns {boolean} True if the document was updated in place, or false when unloaded, saving, or dirty.
 */
export function applyPublishedFile(doc, file, headSha) {
  // Never overwrite a document that has not finished loading, is mid-save, or has unsaved user edits.
  if (!file || !doc?.loaded || doc.saving || doc.text !== doc.savedText)
    return false;

  Object.assign(doc, file, {
    savedText: file.text,
    headSha,
    loading: false,
    error: "",
    refreshError: "",
    unavailable: "",
    removed: false,
    remoteChanged: false,
    saved: true,
    validation: [],
    history: [file.text],
    historyIndex: 0,
  });
  return true;
}
