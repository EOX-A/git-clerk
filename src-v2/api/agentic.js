import {
  buildChatPrompt,
  buildChatHistory,
  parseChatReply,
} from "../helpers/chat-request.js";
import { readEventStream, checkChatResponse } from "../helpers/event-stream.js";
import { getChatConfig } from "../helpers/chat-config.js";
import { chatDraftIdentity, chatOutputPath } from "../helpers/chat-output.js";

/**
 * Send a non-streaming plain-text generation request to the agentic backend's
 * `chat` profile, used for lightweight title generation and smoke tests.
 *
 * @param {string} prompt - Text prompt to submit to `/api/generate`.
 * @param {Object} config - Resolved chat configuration containing `backend.baseUrl` and `preset.projectId`.
 * @param {AbortSignal} [signal] - Optional signal to abort the fetch request.
 * @returns {Promise<Object>} Parsed JSON response payload; rejects with an Error on non-2xx HTTP status.
 */
async function requestChatText(prompt, config, signal) {
  const baseURL = config.backend.baseUrl;

  const response = await fetch(`${baseURL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      prompt,
      profile: "chat",
      output_format: "text",
      project_id: config.preset.projectId,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(`Chat request failed (HTTP ${response.status}).`);
  }

  return response.json();
}

/**
 * Execute a console-only non-streaming chat smoke test against the configured
 * agentic backend while keeping provider credentials on the server.
 *
 * @param {string} prompt - Test prompt text to submit.
 * @param {AbortSignal} [signal] - Optional signal to abort the test request.
 * @returns {Promise<Object>} Parsed JSON response from the backend `chat` profile.
 */
// Console-only chat smoke test. Provider credentials stay on the backend.
export function generateChatTest(prompt, signal) {
  return requestChatText(prompt, getChatConfig(), signal);
}

/**
 * Request a concise 4-to-6-word session title and slugified draft identity in
 * parallel with the first generation turn, returning `undefined` on any failure.
 *
 * @param {string} prompt - User prompt from the initial conversation turn.
 * @param {Object} [config=getChatConfig()] - Resolved chat runtime configuration.
 * @param {AbortSignal} [signal] - Optional abort/timeout signal bounding the request.
 * @returns {Promise<{ id: string, title: string } | undefined>} Normalized draft identity, or `undefined` if unavailable or blocked.
 */
export async function generateSessionTitle(
  prompt,
  config = getChatConfig(),
  signal,
) {
  try {
    // Leave room for the instructions within the backend's 400-character limit.
    const request = Array.from(prompt.trim()).slice(0, 290).join("");

    const response = await requestChatText(
      `Return only a 4 to 6 word title for the request below. Do not use tools.\n\n${request}`,
      config,
      signal,
    );

    const title = response.message ?? response.text;

    // Ignore empty or error-prefixed synthetic messages returned by the backend.
    if (
      typeof title === "string" &&
      !/^\s*\[(Error|Exception|Output blocked):/.test(title)
    )
      return chatDraftIdentity(title);
  } catch {
    // A title request is optional. The final draft or first prompt supplies a title.
  }
}

/**
 * Send a console-only non-streaming request using the active preset's profile
 * and output format to inspect raw backend output without publishing files.
 *
 * @param {string} prompt - Test prompt text to submit.
 * @param {AbortSignal} [signal] - Optional signal to abort the fetch request.
 * @returns {Promise<Object>} Parsed JSON response from `/api/generate`; rejects on non-2xx HTTP status.
 */
// Inspect the configured profile's raw response without publishing files.
export async function generatePresetTest(prompt, signal) {
  const config = getChatConfig();
  const baseURL = config.backend.baseUrl;

  const response = await fetch(`${baseURL}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      prompt,
      profile: config.preset.profile,
      output_format: config.preset.output_format,
      project_id: config.preset.projectId,
      stream: false,
    }),
  });

  if (!response.ok) {
    throw new Error(`Preset request failed (HTTP ${response.status}).`);
  }

  return response.json();
}

/**
 * Run a full chat generation turn against `/api/generate` (streaming SSE or JSON),
 * requesting a parallel title for new sessions and parsing the reply into `{ message, draft }`.
 *
 * @param {Object} options - Generation turn parameters and conversation context.
 * @param {string} options.prompt - User prompt text for this turn.
 * @param {Array<{ role: string, content: string }>} [options.history] - Prior conversation turns.
 * @param {Object | null} [options.draft] - Current file draft map and metadata for follow-up turns.
 * @param {{ id: string, title: string } | null} [options.draftIdentity] - Existing slug/title identity for the session.
 * @param {string} [options.model] - Selected model identifier from `chat.preset.models`.
 * @param {string} [options.branch] - Active Git session branch forwarded via `X-Git-Session-Branch`.
 * @param {string} [options.sessionTitle] - Existing PR session title when editing an open session.
 * @param {Array<Object>} [options.attachments] - Prepared repo or inline context attachments.
 * @param {(identity: { id: string, title: string }) => void} [options.onTitle] - Callback fired when parallel title generation resolves.
 * @param {(event: string, data: Object) => void} onEvent - Callback invoked for each streamed SSE event.
 * @param {AbortSignal} [signal] - Optional signal to cancel generation and parallel title lookup.
 * @returns {Promise<{ message: string, draft: Object | null, draftIdentity?: Object, markdown?: boolean }>} Parsed chat reply and complete file draft; rejects on backend, stream, or validation failure.
 */
// Keep prompt text within the existing backend limit; the chat profile reads history.
export async function streamChat(
  {
    prompt,
    history,
    draft,
    draftIdentity,
    model,
    branch,
    sessionTitle,
    attachments,
    onTitle,
  },
  onEvent,
  signal,
) {
  const config = getChatConfig();
  if (!config.enabled) throw new Error(config.preset.ui.disabledMessage);

  const baseURL = config.backend.baseUrl;
  const requestPrompt = buildChatPrompt(prompt, config);
  const identity =
    draftIdentity || (draft?.id ? { id: draft.id, title: draft.title } : null);
  const outputPath = chatOutputPath(
    config.preset.outputFile,
    draft,
    identity?.id,
  );
  const currentContent = outputPath ? draft?.files?.[outputPath] : undefined;

  // Include X-Git-Session-Branch on follow-ups and forward current outputFile text in the preset's configured inputField.
  const generation = fetch(`${baseURL}/api/generate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: config.backend.stream ? "text/event-stream" : "application/json",
      ...(branch ? { "X-Git-Session-Branch": branch } : {}),
    },
    credentials: "same-origin",
    signal,
    body: JSON.stringify({
      prompt: requestPrompt,
      history: buildChatHistory(history, draft),
      profile: config.preset.profile,
      output_format: config.preset.output_format,
      project_id: config.preset.projectId,
      stream: config.backend.stream,
      ...(model ? { model } : {}),
      ...(attachments?.length ? { attachments } : {}),
      ...(outputPath &&
      config.preset.context.inputField &&
      currentContent !== undefined
        ? {
            [config.preset.context.inputField]:
              typeof currentContent === "string" ? currentContent : "",
          }
        : {}),
    }),
  });

  const namingController = new AbortController();
  let titleIdentity;

  // Request a short title in parallel only on the initial turn of an unnamed new session.
  if (!branch && !sessionTitle && !draft && !identity) {
    const titleSignal = AbortSignal.any([
      namingController.signal,
      AbortSignal.timeout(15_000),
      ...(signal ? [signal] : []),
    ]);

    titleIdentity = generateSessionTitle(prompt, config, titleSignal).then(
      (generated) => {
        if (!generated || titleSignal.aborted) return null;
        onTitle?.(generated);
        return generated;
      },
    );
  }

  try {
    const payload = await readChatResult(
      await generation,
      config.backend.stream,
      onEvent,
      signal,
    );
    const generatedIdentity = payload && (await titleIdentity);
    signal?.throwIfAborted();

    const result = parseChatReply(payload, config, {
      outputPath,
      identity: identity ?? generatedIdentity,
      sessionTitle: sessionTitle || draft?.title,
      prompt,
    });

    // Reject incomplete responses so partial or malformed outputs never enter publication.
    if (!result || typeof result.message !== "string" || !("draft" in result))
      throw new Error(
        "The response did not include a complete draft or reply. No files were saved. Ask for complete files and retry.",
      );

    return result;
  } finally {
    namingController.abort();
  }
}

/**
 * Consume either a direct JSON response or an SSE event stream from `/api/generate`,
 * capturing the final `STATE_DELTA` payload and verifying a successful `RUN_FINISHED` event.
 *
 * @param {Response} response - Fetch Response object from `/api/generate`.
 * @param {boolean} stream - True to parse SSE events, false to parse a single JSON response body.
 * @param {(event: string, data: Object) => void} onEvent - Callback notified of each parsed SSE event.
 * @param {AbortSignal} [signal] - Optional signal to abort stream consumption.
 * @returns {Promise<Object | null>} Final response payload when generation finishes cleanly, or `null` if truncated; rejects on `RUN_ERROR` or blocked output.
 */
async function readChatResult(response, stream, onEvent, signal) {
  if (!stream) {
    await checkChatResponse(response);
    return response.json();
  }

  let payload;
  let finished = false;

  // Inspect each SSE event for run errors, inline error chunks, state deltas, and completion status.
  await readEventStream(
    response,
    (event, data) => {
      if (
        event === "RUN_ERROR" ||
        (event === "TEXT_MESSAGE_CONTENT" &&
          /^\s*\[(Error|Exception|Output blocked):/.test(data.chunk || ""))
      )
        throw new Error(
          "Chat generation failed. Check the backend logs or retry your request.",
        );

      if (event === "STATE_DELTA") payload = data;

      if (event === "RUN_FINISHED") {
        if (data.status !== "success")
          throw new Error(
            "Generation could not complete. Try rephrasing your request.",
          );
        finished = true;
      }

      onEvent(event, data);
    },
    signal,
  );

  return finished ? payload : null;
}
