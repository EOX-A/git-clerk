export async function copyText(text) {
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
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
    if (ranges.length) {
      selection.removeAllRanges();
      for (const range of ranges) selection.addRange(range);
    }
  }
}
