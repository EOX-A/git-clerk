/**
 * Verify that an HTTP chat response succeeded, extracting backend validation or
 * rate-limit details from HTTP 400, 422, and 429 JSON error bodies before throwing.
 *
 * @param {Response} response - Fetch API Response returned by the agentic backend.
 * @returns {Promise<void>} Resolves when `response.ok` is true; throws an `Error` with status and detail otherwise.
 */
// Consume SSE incrementally; network chunks need not end at frame/UTF-8 boundaries.
export async function checkChatResponse(response) {
  if (!response.ok) {
    let detail = "";

    // Include backend detail messages for client validation (400/422) and rate-limit (429) responses.
    if ([400, 422, 429].includes(response.status)) {
      try {
        const body = await response.json();
        if (typeof body.detail === "string")
          detail = body.detail.slice(0, 1500);
        else if (Array.isArray(body.detail))
          detail = body.detail
            .map((item) => item.msg)
            .filter(Boolean)
            .join(" ")
            .slice(0, 1500);
      } catch {
        /* Non-JSON error responses retain the HTTP status. */
      }
    }

    throw new Error(
      `Chat request failed (HTTP ${response.status}).${detail ? ` ${detail}` : ""}`,
    );
  }
}

/**
 * Consume a `text/event-stream` HTTP response incrementally across arbitrary
 * chunk and UTF-8 byte boundaries, emitting parsed JSON event payloads to `onEvent`.
 *
 * @param {Response} response - Fetch API Response with a readable SSE body stream.
 * @param {(event: string, data: any) => void} onEvent - Callback invoked for each complete SSE frame with a `data:` payload.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel reading in flight.
 * @returns {Promise<void>} Resolves when the stream closes cleanly; throws on HTTP, content-type, size, or truncation errors.
 */
export async function readEventStream(response, onEvent, signal) {
  await checkChatResponse(response);
  if (
    !response.headers.get("content-type")?.includes("text/event-stream") ||
    !response.body
  )
    throw new Error(
      "The backend did not return a chat stream. Check the API URL and server response.",
    );

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  /**
   * Parse a single `\n\n`-delimited SSE frame and forward its JSON `data:` lines.
   *
   * @param {string} frame - Raw SSE frame text excluding the trailing blank line.
   * @returns {void}
   */
  const emit = (frame) => {
    let event = "message";
    const data = [];
    for (const line of frame.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (data.length) onEvent(event, JSON.parse(data.join("\n")));
  };

  try {
    while (true) {
      signal?.throwIfAborted();
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      // A CR may arrive separately from the following LF.
      buffer = buffer.replace(/\r\n/g, "\n");

      let boundary;
      while ((boundary = buffer.indexOf("\n\n")) !== -1) {
        emit(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 2);
      }

      // Guard against unbounded single-frame accumulation in memory.
      if (buffer.length > 2_000_000)
        throw new Error("Chat stream exceeded the supported size.");
      if (done) break;
    }

    // Any leftover unframed text means the connection closed mid-event.
    if (buffer.trim())
      throw new Error("The chat stream ended before its final event.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/**
 * Extract and unescape the top-level `"message"` string from a partial or
 * fenced JSON reply while a chat response is still streaming.
 *
 * @param {string} text - Cumulative raw text received from `TEXT_MESSAGE_CONTENT` chunks.
 * @returns {string} Decoded conversational message prefix available so far, or `""` before `"message"` starts.
 */
// Only the conversational message is shown while the JSON draft is streaming.
export function streamedMessage(text) {
  const match = /^\s*(?:```(?:json)?\s*)?\{\s*"message"\s*:\s*"/i.exec(text);
  if (!match) return "";

  const value = text.slice(match[0].length);
  let result = "";

  // Walk the JSON string literal character-by-character, decoding escape sequences until the closing quote or end of buffer.
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '"') break;
    if (value[i] !== "\\") {
      result += value[i];
      continue;
    }

    const escape = value[++i];
    if (!escape) break;

    if (escape === "u") {
      const hex = value.slice(i + 1, i + 5);
      if (!/^[a-f\d]{4}$/i.test(hex)) break;
      result += String.fromCharCode(parseInt(hex, 16));
      i += 4;
    } else {
      result +=
        {
          n: "\n",
          r: "\r",
          t: "\t",
          b: "\b",
          f: "\f",
          '"': '"',
          "\\": "\\",
          "/": "/",
        }[escape] ?? "";
    }
  }

  return result;
}
