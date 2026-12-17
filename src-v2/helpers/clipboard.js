/**
 * Copy a string to the system clipboard using the async Clipboard API when permitted,
 * falling back to a temporary offscreen `<textarea>` while preserving focus and selection.
 *
 * @param {string} text - Text content to place on the clipboard.
 * @returns {Promise<void>} Resolves when copied, or rejects with an `Error` if clipboard access fails.
 */
export async function copyText(text) {
  // Prefer the modern async Clipboard API when feature policy does not block it.
  if (
    navigator.clipboard?.writeText &&
    document.featurePolicy?.allowsFeature("clipboard-write") !== false
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Some hosts expose the API but reject writes from an embedded app.
    }
  }

  // Snapshot current focus and selection ranges before mounting the fallback textarea.
  const previousFocus = document.activeElement;
  const selection = window.getSelection();
  const ranges = Array.from(
    { length: selection?.rangeCount ?? 0 },
    (_, index) => selection.getRangeAt(index).cloneRange(),
  );

  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.tabIndex = -1;
  field.style.cssText =
    "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  document.body.append(field);

  try {
    field.focus({ preventScroll: true });
    field.select();
    if (!document.execCommand("copy")) throw new Error("Clipboard unavailable");
  } finally {
    // Always remove the temporary textarea and restore the user's prior focus and text selection.
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
    if (ranges.length) {
      selection.removeAllRanges();
      for (const range of ranges) selection.addRange(range);
    }
  }
}
