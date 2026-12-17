// Prepare the transport bundle only; content validation belongs to the backend.
/**
 * Validate that a generated AI draft includes a non-empty session title and a
 * files map, then package it into a broker publish transport bundle.
 *
 * @param {{ title?: string, files?: Record<string, any> } | null | undefined} draft - Generated AI draft containing a PR title and path-to-content files.
 * @param {AbortSignal} [signal] - Optional abort signal checked before packaging the draft.
 * @returns {{ draft: Object, staged_files: Record<string, any> }} Prepared publish bundle ready for Git broker submission; throws on missing title/files or abort.
 */
export function prepareChatDraft(draft, signal) {
  signal?.throwIfAborted();

  // Require a non-empty PR title and a files payload without enforcing domain-specific schema rules here.
  if (
    !draft ||
    typeof draft.title !== "string" ||
    !draft.title.trim() ||
    !draft.files
  )
    throw new Error(
      "The response did not include a session title and complete files. Ask for complete files.",
    );

  const bundle = { draft, staged_files: draft.files };
  return bundle;
}
