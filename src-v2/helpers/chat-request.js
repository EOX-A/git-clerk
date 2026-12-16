import { getChatConfig } from "./chat-config.js";
import { chatDraftIdentity, chatOutputPath } from "./chat-output.js";

/**
 * Count Unicode code points in a string so prompt length checks match the
 * backend's character counting semantics.
 *
 * @param {string} value - String to measure.
 * @returns {number} Number of Unicode code points in `value`.
 */
// Match the existing backend's prompt perimeter. Context uses its history field.
const characterCount = (value) => Array.from(value).length;

/**
 * Format a compact user prompt with the preset's output instructions and enforce
 * the agentic backend's 400-character non-URL / 1000-character total prompt limit.
 *
 * @param {string} message - User message text from the composer.
 * @param {Object} [config=getChatConfig()] - Resolved chat preset configuration.
 * @returns {string} Formatted prompt ready to send to the backend; throws an `Error` if empty or overlong.
 */
export function buildChatPrompt(message, config = getChatConfig()) {
  const fileExample = JSON.stringify(config.preset.fileExample);
  const prefix = config.preset.outputFile
    ? `${config.preset.promptInstructions}. No Git writes.\nRequest: `
    : `${config.preset.promptInstructions}, no Git writes. Return {"message":"reply","draft":null}; for edits draft={"title":"PR title","files":${fileExample}}. Message first.\nRequest: `;

  const text = message.trim();
  if (!text) throw new Error("Enter a message before sending.");

  const prompt = prefix + text;
  const withoutURLs = prompt.replace(/https?:\/\/\S+/g, "").trim();

  // Reject overlong messages before starting a request so the text stays in the composer.
  if (characterCount(prompt) > 1000 || characterCount(withoutURLs) > 400)
    throw new Error(
      `Keep your message within ${Math.max(0, 400 - characterCount(prefix))} characters, excluding URLs (1000 characters total including request formatting). The backend limits prompt text to 400 characters.`,
    );

  return prompt;
}

/**
 * Build the `history` array for a generation request, retaining up to 40 recent
 * turns and appending any existing session draft files as the final context entry.
 *
 * @param {Array<{ role: string, content: string }>} [history=[]] - Prior user and assistant messages.
 * @param {object} [draft] - Current files and optional active and unsaved editor paths.
 * @returns {Array<{ role: string, content: string }>} Bounded conversation history array for the backend payload.
 */
export function buildChatHistory(history = [], draft) {
  // Reserve one slot among the 40-message history budget when an existing draft is appended.
  const context = history
    .filter(
      ({ role, content }) =>
        ["user", "assistant"].includes(role) && typeof content === "string",
    )
    .slice(draft ? -39 : -40)
    .map(({ role, content }) => ({ role, content }));

  if (draft) {
    const { files, activePath, unsavedPaths } = draft;
    const snapshot = {
      files,
      ...(activePath ? { active_file: activePath } : {}),
      ...(unsavedPaths?.length ? { unsaved_files: unsavedPaths } : {}),
    };
    context.push({
      role: "user",
      content: `Current draft in Git Clerk. Use active_file as the default edit target when present. Preserve unsaved edits, existing paths, IDs and unmentioned fields. Return complete contents for changed files only. Unlisted files stay unchanged.\n${JSON.stringify(snapshot)}`,
    });
  }

  return context;
}

/**
 * Extract a balanced leading JSON object (`{ ... }`) from a text reply so
 * trailing grounded citations or commentary after the closing brace are ignored.
 *
 * @param {string} text - Trimmed reply text starting with `{`.
 * @returns {string} Balanced leading JSON object slice, or `""` if not found or unbalanced.
 */
// Chat may append grounded citations after a JSON reply.
function leadingObject(text) {
  if (!text.startsWith("{")) return "";
  let depth = 0,
    quoted = false,
    escaped = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return text.slice(0, i + 1);
  }

  return "";
}

/**
 * Parse and normalize a backend chat response (structured object, raw `outputFile`
 * profile output, fenced JSON, or plain conversational text) into `{ message, draft, ... }`.
 *
 * @param {Record<string, any> | null | undefined} payload - Decoded response or final SSE `STATE_DELTA` payload.
 * @param {Object} [config=getChatConfig()] - Resolved chat preset configuration.
 * @param {{ identity?: { title: string, id: string }, sessionTitle?: string, prompt?: string, outputPath?: string }} [naming] - Optional naming context for resolving draft titles, IDs, and templated output paths.
 * @returns {{ message: string, draft: Object | null, markdown?: string, draftIdentity?: { title: string, id: string } } | null} Normalized chat reply, or `null` if the response is an error, refusal, or incomplete JSON draft.
 */
// The existing chat profile returns text, including JSON requested in the prompt.
export function parseChatReply(payload, config = getChatConfig(), naming) {
  // Reject explicit error/refusal payloads or replies starting with a backend error banner.
  if (
    payload?.error ||
    ["error", "failed", "refused"].includes(payload?.status)
  )
    return null;
  if (
    [
      payload?.message,
      payload?.text,
      payload?.raw_text,
      payload?.markdown,
    ].some(
      (value) =>
        typeof value === "string" &&
        /^\s*\[(Error|Exception|Output blocked):/.test(value),
    )
  )
    return null;

  const resolveIdentity = (draftTitle) =>
    naming?.identity ??
    chatDraftIdentity(
      naming?.sessionTitle,
      draftTitle,
      naming?.prompt,
      config.preset.ui.sessionTitle,
      "New session",
    );

  const finishReply = (reply) => {
    if (!naming) return reply;
    if (!reply.draft) return { ...reply, draftIdentity: resolveIdentity() };
    return {
      ...reply,
      draft: { ...reply.draft, ...resolveIdentity(reply.draft.title) },
    };
  };

  // Accept pre-parsed `{ message, draft }` objects directly from top-level or `payload.data`.
  if (
    typeof payload?.message === "string" &&
    "draft" in payload &&
    (payload.draft === null || Object.hasOwn(payload.draft ?? {}, "files"))
  )
    return finishReply(payload);
  if (typeof payload?.data?.message === "string" && "draft" in payload.data)
    return finishReply(payload.data);

  // Raw-output profiles need an explicit destination; never guess a repository path.
  if (config.preset.outputFile) {
    const format = config.preset.output_format;
    const content =
      format === "a2ui"
        ? (payload?.components ?? payload?.data)
        : (payload?.markdown ??
          payload?.data ??
          payload?.message ??
          payload?.text ??
          payload?.raw_text ??
          payload?.components);
    if (content === undefined || content === null || content === "")
      return null;
    if (format === "markdown" && typeof content !== "string") return null;

    const heading =
      typeof content === "string" ? /^#[ \t]+(.+)/m.exec(content)?.[1] : null;
    const identity = resolveIdentity(heading);
    const path =
      naming?.outputPath ||
      chatOutputPath(config.preset.outputFile, null, identity.id);

    return {
      message: "Changes are ready.",
      ...(format === "markdown" ? { markdown: content } : {}),
      draft: {
        ...identity,
        files: { [path]: content },
      },
    };
  }

  const message =
    payload?.message ??
    payload?.text ??
    payload?.markdown ??
    payload?.raw_text ??
    (typeof payload?.data === "string" ? payload.data : null);
  if (typeof message !== "string" || !message.trim()) return null;

  // Try parsing the raw text, a leading JSON object with trailing citations, or fenced JSON blocks.
  const text = message.trim();
  const candidates = [
    text,
    leadingObject(text),
    ...Array.from(text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi), (match) =>
      match[1].trim(),
    ),
  ];

  for (const candidate of candidates) {
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value.message === "string" && "draft" in value)
        return finishReply(value);
    } catch {
      /* Ordinary conversational replies are allowed without a file draft. */
    }
  }

  // Treat truncated or malformed JSON-like replies as failures rather than conversational text.
  if (/^\s*\{|^\s*```(?:json)?\s*\{/i.test(text)) return null;

  return finishReply({ message, draft: null });
}
