/**
 * Create a word-grouped text reveal controller for an assistant chat message,
 * pacing received Markdown smoothly while respecting reduced-motion and hidden-tab states.
 *
 * @param {{ text: string, revealing?: boolean }} message - Reactive chat message object whose `text` and `revealing` fields are updated.
 * @returns {{ update: (text: string) => void, finish: () => void }} Methods to advance the target text or complete the reveal immediately.
 */
// Pace received Markdown independently of publishing and route changes.
export function createChatTextReveal(message) {
  const wordEnd = /\S*\s*/y;
  let target = message.text;
  let advance = 1;
  let timer;

  /**
   * Cancel any pending timer and immediately display the full target message text.
   *
   * @returns {void}
   */
  function finish() {
    clearTimeout(timer);
    timer = undefined;
    message.text = target;
    message.revealing = false;
  }

  /**
   * Reveal the next word group and schedule the following tick while more text remains.
   *
   * @returns {void}
   */
  function revealNext() {
    // Skip animation when the browser tab is hidden so background turns finish immediately.
    if (globalThis.document?.hidden) return finish();

    wordEnd.lastIndex = Math.min(message.text.length + advance, target.length);
    wordEnd.exec(target);
    message.text = target.slice(0, wordEnd.lastIndex);
    message.revealing = message.text.length < target.length;
    timer = message.revealing ? setTimeout(revealNext, 32) : undefined;
  }

  /**
   * Update the target Markdown string as new stream chunks arrive, scaling the
   * reveal step size or completing at once when reduced motion is active.
   *
   * @param {string} text - Latest cumulative message text.
   * @returns {void}
   */
  function update(text) {
    if (text === target) return;
    target = text;

    // Show immediately if the text was replaced non-incrementally or the user prefers reduced motion.
    if (
      !target.startsWith(message.text) ||
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    )
      return finish();

    // Use larger word groups for long replies to keep the reveal brief.
    advance = Math.max(
      1,
      Math.ceil((target.length - message.text.length) / 80),
    );
    if (timer === undefined) revealNext();
  }

  return { update, finish };
}
