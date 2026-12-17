/**
 * Create an incremental JSON stream scanner that detects `draft.files` entries
 * as chunks arrive and notifies preview callbacks with generating and completed file states.
 *
 * @param {(file: { path: string, status: "Generating" | "Generated", content?: unknown }) => void} onFile - Callback invoked when a file entry starts or completes.
 * @param {((file: { path: string, status: "Generating", source: string }) => void) | null} [onPartial] - Optional callback receiving raw partial file source after each chunk.
 * @returns {(chunk: string) => void} Chunk consumer function to invoke for each streamed text delta.
 */
// Preview only. The final backend reply supplies the files for publication.
export function createChatDraftStream(onFile, onPartial) {
  let text = "",
    offset = 0,
    stringStart = -1,
    escaped = false;
  let started = false,
    finished = false,
    fileCount = 0;
  let file;
  const stack = [];

  /**
   * Parse a completed JSON value slice for the active `draft.files` entry and
   * emit its `"Generated"` preview state when valid.
   *
   * @param {number} end - Exclusive character offset marking the end of the file value in `text`.
   * @returns {void}
   */
  const finishFile = (end) => {
    try {
      const content = JSON.parse(text.slice(file.start, end));
      onFile({ path: file.path, status: "Generated", content });
    } catch {
      // A malformed value cannot become a completed preview.
    }
    file = null;
  };

  return (chunk) => {
    text += chunk;

    for (; offset < text.length && !finished; offset++) {
      const char = text[offset];
      const parent = stack.at(-1);

      // Inside a JSON string literal, track escape sequences and closing quotes.
      if (stringStart !== -1) {
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') {
          if (parent?.expectsKey) {
            try {
              parent.key = JSON.parse(text.slice(stringStart, offset + 1));
            } catch {
              finished = true;
            }
            parent.expectsKey = false;
          }
          // A string-valued file entry finishes at its closing quote.
          if (file?.start === stringStart) finishFile(offset + 1);
          stringStart = -1;
        }
        continue;
      }

      // Require the stream to begin with a root JSON object (optionally inside a Markdown code fence).
      if (!started) {
        if (char !== "{") continue;
        if (!/^\s*(?:```(?:json)?\s*)?$/i.test(text.slice(0, offset))) {
          finished = true;
          continue;
        }
        started = true;
      }

      // Within `draft.files`, detect key/value boundaries and cap live preview tracking at 100 files.
      if (parent?.isFiles) {
        if (file && (char === "," || char === "}")) finishFile(offset);
        if (parent.awaitingValue && !/\s/.test(char)) {
          parent.awaitingValue = false;
          if (fileCount++ < 100) {
            file = { path: parent.key, start: offset };
            onFile({ path: file.path, status: "Generating" });
          }
        }
        if (char === ":") parent.awaitingValue = true;
      }

      // Track nested object/array depth so `draft.files` values of any JSON shape close at the right boundary.
      if (char === '"') stringStart = offset;
      else if (char === "{" || char === "[") {
        const path = parent ? [...parent.path, parent.key] : [];
        stack.push({
          path,
          expectsKey: char === "{",
          isFiles:
            char === "{" &&
            path.length === 2 &&
            path[0] === "draft" &&
            path[1] === "files",
        });
      } else if (char === "}" || char === "]") {
        stack.pop();
        if (file && stack.at(-1)?.isFiles) finishFile(offset + 1);
        if (!stack.length) finished = true;
      } else if (char === "," && parent) parent.expectsKey = true;
    }

    // Emit the latest raw slice for an in-progress file entry so the workspace can preview partial text.
    if (file && onPartial)
      onPartial({
        path: file.path,
        status: "Generating",
        source: text.slice(file.start, offset),
      });
  };
}
