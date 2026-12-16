import { reactive } from "vue";
import { serializeDraftFiles } from "../api/draft-files.js";
import { streamedMessage } from "./event-stream.js";
import { buildChatPrompt } from "./chat-request.js";
import { createChatDraftStream } from "./chat-draft-stream.js";
import { chatDraftIdentity, chatOutputPath } from "./chat-output.js";
import { getChatConfig, getMediaUploadConfig } from "./chat-config.js";
import {
  isImageFile,
  isPdfFile,
  readContextAttachment,
  resolveMediaType,
  validateMediaFiles,
} from "../api/media-upload.js";

const CONTEXT_INTENT_RE =
  /\b(?:as|for)\s+(?:story\s+)?context\b|\buse\s+(?:the\s+)?(?:content|text|info|information|data)\s+(?:of|from|in)\b|\b(?:summarize|summarise|read|extract|based\s+on|from)\b[^.!?\n]{0,30}\b(?:this|the|attached)\b/i;

const REPO_UPLOAD_INTENT_RE =
  /\b(?:upload|save|commit)\s+(?:this|it|these|them|the\s+(?:file|pdf|image|photo|picture|media|asset))?\b|\b(?:add|include|insert|embed|place|put|use)\b[^.!?\n]{0,60}\b(?:to|in|into|on|as)\b[^.!?\n]{0,40}\b(?:story|stories|dashboard|page|article|post|document|doc|markdown|header|hero|background|banner|cover|repo|repository|assets?|branch)\b|\b(?:add|use)\s+(?:this|it)\b/i;

/**
 * Determine whether the user's prompt asks to commit/upload an attached image
 * into the repository rather than only reading it as conversational context.
 *
 * @param {string} prompt - User message text submitted from the chat composer.
 * @returns {boolean} True when the prompt expresses repository upload or asset-embedding intent.
 */
export function shouldUploadImageToRepo(prompt) {
  if (typeof prompt !== "string" || !prompt.trim()) return false;

  // Treat explicit "use as context / summarize / extract" phrasing as context-only unless upload/save/commit is also named.
  if (
    CONTEXT_INTENT_RE.test(prompt) &&
    !/\b(?:upload|save|commit)\b/i.test(prompt)
  )
    return false;

  return REPO_UPLOAD_INTENT_RE.test(prompt);
}

/**
 * Classify each attached file as either a repository upload (`"repo"`) or
 * an inline prompt context attachment (`"context"`) based on media config and prompt intent.
 *
 * @param {File[]} attachments - Browser File objects attached in the composer.
 * @param {{ text?: string }} payload - Outgoing message payload containing the prompt text.
 * @param {{ enabled?: boolean } | null | undefined} mediaConfig - Active media-upload configuration.
 * @returns {Array<"repo" | "context">} Target destination for each attachment in input order.
 */
function resolveAttachmentTargets(attachments, payload, mediaConfig) {
  const promptWantsRepoUpload = shouldUploadImageToRepo(payload.text);

  return attachments.map((file) => {
    if (!mediaConfig?.enabled) return "context";

    // PDFs default to context extraction unless the prompt explicitly asks to upload, save, or commit them.
    if (isPdfFile(file)) {
      return /\b(?:upload|save|commit)\b/i.test(payload.text || "")
        ? "repo"
        : "context";
    }

    return promptWantsRepoUpload ? "repo" : "context";
  });
}

/**
 * Insert or replace a file entry in a reactive file list matched by its
 * workspace-relative `path`.
 *
 * @param {Array<{ path: string, [key: string]: any }>} files - Target array of file descriptors to mutate.
 * @param {{ path: string, [key: string]: any }} file - Updated or newly streamed file descriptor.
 * @returns {void}
 */
function updateFile(files, file) {
  const index = files.findIndex((item) => item.path === file.path);
  if (index === -1) files.push(file);
  else files[index] = file;
}

/**
 * Create a reactive chat conversation controller that manages prompt validation,
 * media/context attachments, streaming generation, in-memory preview drafts, and
 * Git broker publication across New Session and PR workspace routes.
 *
 * @param {Object} options - Conversation dependency callbacks and runtime configuration.
 * @param {() => Promise<void>} options.connect - Ensure Git/broker identity is initialized before running.
 * @param {Function} options.generate - Stream or fetch AI generation results from the agentic backend.
 * @param {Function} options.prepare - Validate and package a draft into a broker publish bundle.
 * @param {Function} options.publish - Create or update a draft PR and commit staged files via the Git broker.
 * @param {Function} [options.uploadMedia] - Upload binary/media attachments to the active session branch.
 * @param {Function} [options.createDraft] - Pre-create an empty draft PR when repo media uploads precede generation.
 * @param {Function} [options.generateTitle] - Request a short session title in parallel for new sessions.
 * @param {Function} options.onSaved - Callback invoked after a confirmed broker publication.
 * @param {Function} [options.loadDraft] - Load existing branch files as draft context before follow-up turns.
 * @param {Object} [options.config] - Resolved chat preset and backend configuration.
 * @param {Object} [options.mediaConfig] - Resolved media-upload limits and target configuration.
 * @returns {{ state: Object, sendMethod: Function, retryMethod: Function, cancelMethod: Function }} Reactive conversation state and action methods.
 */
export function createChatConversation({
  connect,
  generate,
  prepare,
  publish,
  uploadMedia,
  createDraft,
  generateTitle,
  onSaved,
  loadDraft = async () => null,
  config = getChatConfig(),
  mediaConfig,
}) {
  const state = reactive({
    messages: [],
    busy: false,
    reviewInEditor: false,
    phase: "idle",
    progress: "",
    error: "",
    draft: null,
    draftIdentity: null,
    pending: null,
    session: null,
    completed: 0,
    previewFiles: [],
    savedFiles: [],
    publication: null,
  });
  let controller;
  let saveAttempt = {};
  let assistant;

  /**
   * Format generation or broker publication failures into a user-facing error
   * message, distinguishing unconfirmed saves and 403 permission denials.
   *
   * @param {Error & { code?: string, status?: number }} cause - Caught error from generation, preparation, or publishing.
   * @returns {void}
   */
  const errorMethod = (cause) => {
    // Flag saves where the broker write may have succeeded before a connection drop so Retry reconciles first.
    const unconfirmed =
      state.phase === "saving" && (saveAttempt.uncertain || saveAttempt.result);
    if (assistant) assistant.fileStage = unconfirmed ? "unconfirmed" : "failed";

    state.error = unconfirmed
      ? "GitClerk could not confirm that the files were saved. Retry saving to check the session branch."
      : ["BROKER_DRY_RUN", "BROKER_AUTHOR_REQUIRED"].includes(cause.code)
        ? cause.message
        : cause.status === 403
          ? "The Git broker denied the save. Check your repository access and session branch."
          : cause.status
            ? "The Git broker could not save the draft. Retry saving to check the result."
            : cause.message || "The request failed. Please retry.";

    state.messages.push({
      id: crypto.randomUUID(),
      role: "error",
      text: state.error,
    });
  };

  /**
   * Package the pending AI draft into a transport bundle and publish it to a
   * new or existing session PR through the Git broker, recording confirmed files.
   *
   * @returns {Promise<void>} Resolves once the broker commit and PR metadata are verified and stored.
   */
  const saveMethod = async () => {
    if (!config.publishing.enabled)
      throw new Error("Saving drafts from chat is disabled for this instance.");
    if (state.session && !config.publishing.updateExistingSession)
      throw new Error(
        "Chat updates to existing sessions are disabled for this instance.",
      );

    state.phase = "preparing";
    state.progress = "Preparing files…";
    const bundle = await prepare(state.pending, controller.signal);
    controller.signal.throwIfAborted();

    state.phase = "saving";
    if (assistant) assistant.fileStage = "publishing";

    // A draft PR pre-created solely for media uploads still counts as the initial draft save rather than an update.
    const updating = Boolean(state.session && !saveAttempt.createdForUpload);
    state.progress = updating
      ? `Updating files in session #${state.session.number}…`
      : state.session
        ? `Saving files to draft session #${state.session.number}…`
        : "Creating your draft…";

    const result = await publish(
      bundle,
      saveAttempt,
      state.session ? { ...state.session } : null,
    );

    // Store the verified commit SHA and exact serialized documents so FileWorkspace can update clean tabs in place.
    state.session = { ...result.session, headSha: result.commitSha };
    state.publication = { session: state.session, documents: result.documents };
    state.savedFiles = [
      ...new Set([
        ...state.savedFiles,
        ...result.files.map((file) => file.path),
      ]),
    ];

    state.messages.push({
      id: crypto.randomUUID(),
      role: "assistant",
      text: result.files.length
        ? `Saved ${result.files.length} ${result.files.length === 1 ? "file" : "files"} to session #${state.session.number}.`
        : "These files already match the session branch.",
      previewInWorkspace: assistant?.previewInWorkspace,
      files: result.files.map((file) =>
        assistant?.previewInWorkspace
          ? { path: file.path, status: "Saved" }
          : {
              ...file,
              status: "Saved",
              content: bundle.staged_files[file.path],
            },
      ),
      fileStage: "saved",
      turnDiff: {
        beforeSha: result.beforeSha,
        documents: result.documents,
      },
      pr: {
        updated: updating,
        draft: state.session.status === "draft",
        number: state.session.number,
        title: state.session.title || bundle.draft.title,
        branch: state.session.branch,
        url: state.session.url,
        provider: state.session.provider,
        repositoryUrl: state.session.repositoryUrl,
      },
    });

    // Move the same generated file previews into the confirmed publication message.
    if (assistant) assistant.files = [];
    state.pending = null;
    saveAttempt = {};
    state.completed++;
    onSaved(state.session, state);
  };

  /**
   * Execute a full conversation turn (attachment upload/reading, branch context
   * loading, streaming generation, and automatic or retry publication).
   *
   * @param {{ text: string, model?: string, attachments?: File[] }} [payload] - User turn input; omitted when retrying a pending save.
   * @param {Object | null} [session] - Active PR session when sending from an existing session workspace.
   * @param {object} [editor] - Local buffers and editor callback captured at send time.
   * @returns {Promise<void>}
   */
  const runMethod = async (payload, session, editor) => {
    const current = new AbortController();
    controller = current;
    state.busy = true;
    state.error = "";
    try {
      await connect();
      current.signal.throwIfAborted();
      if (payload) {
        state.reviewInEditor = Boolean(
          editor && Object.keys(editor.edits).length,
        );
        const pendingDraft = state.pending;
        state.pending = null;
        let activeSession =
          session || state.session || saveAttempt.draftSession || null;
        let createdForUpload = Boolean(saveAttempt.createdForUpload);
        const attachments = payload.attachments || [];
        // Cap conversation history to the last 40 user/assistant/error turns and map errors to assistant role for the backend.
        const history = state.messages
          .filter((message) =>
            ["user", "assistant", "error"].includes(message.role),
          )
          .slice(-40)
          .map(({ role, text, historyText }) => ({
            role: role === "error" ? "assistant" : role,
            content: historyText ?? text,
          }));
        const userMessage = reactive({
          id: crypto.randomUUID(),
          role: "user",
          text: payload.text.trim(),
          ...(attachments.length
            ? {
                attachments: attachments.map((file) => ({
                  name: file.name,
                  size: file.size,
                  type: resolveMediaType(file),
                  source: "context",
                  previewUrl:
                    typeof Blob !== "undefined" &&
                    file instanceof Blob &&
                    typeof URL?.createObjectURL === "function" &&
                    isImageFile(file)
                      ? URL.createObjectURL(file)
                      : null,
                })),
              }
            : {}),
        });
        state.messages.push(userMessage);

        let preparedAttachments;
        if (attachments.length) {
          const activeMediaConfig = mediaConfig || getMediaUploadConfig();
          const targets = resolveAttachmentTargets(
            attachments,
            payload,
            activeMediaConfig,
          );
          const repoIndexes = [];
          const contextIndexes = [];
          targets.forEach((target, index) => {
            if (target === "repo") repoIndexes.push(index);
            else contextIndexes.push(index);
          });

          const resolvedAttachments = new Array(attachments.length);

          if (repoIndexes.length) {
            const repoFiles = repoIndexes.map((index) => attachments[index]);
            // When uploading repo assets from New Session, pre-create a named draft PR first so media commits have a target branch.
            if (activeMediaConfig.target === "repo" && !activeSession) {
              if (!createDraft) {
                throw new Error(
                  "Draft session creation is not configured for repo uploads.",
                );
              }
              state.phase = "uploading";
              state.progress = "Preparing a draft session for attached files…";
              // Bound parallel title generation to 8 seconds so slow title responses do not block media upload.
              const titleSignal = AbortSignal.any([
                AbortSignal.timeout(8_000),
                current.signal,
              ]);
              const generatedIdentity = generateTitle
                ? await generateTitle(
                    payload.text.trim(),
                    config,
                    titleSignal,
                  ).catch(() => null)
                : null;
              current.signal.throwIfAborted();
              const identity =
                state.draftIdentity ||
                generatedIdentity ||
                chatDraftIdentity(payload.text.trim());
              state.draftIdentity = identity;
              saveAttempt.creation ||= {};
              const draftSession = await createDraft(
                identity,
                saveAttempt.creation,
                (progressText) => {
                  state.progress = progressText;
                },
              );
              current.signal.throwIfAborted();
              saveAttempt.draftSession = draftSession;
              saveAttempt.createdForUpload = true;
              activeSession = draftSession;
              state.session = { ...draftSession };
              createdForUpload = true;
            }
            state.phase = "uploading";
            state.progress = "Uploading attached files…";
            if (!uploadMedia) {
              throw new Error("Media upload is not configured.");
            }
            const uploadResult = await uploadMedia(repoFiles, activeSession);
            current.signal.throwIfAborted();
            // Advance the session head SHA immediately after committing uploaded media files.
            if (activeSession && uploadResult?.commitSha) {
              activeSession = {
                ...activeSession,
                headSha: uploadResult.commitSha,
              };
              state.session = { ...activeSession };
              if (saveAttempt.draftSession) {
                saveAttempt.draftSession = { ...activeSession };
              }
            }
            const uploadedFiles = uploadResult?.files || [];
            repoIndexes.forEach((origIndex, uploadIndex) => {
              const file = uploadedFiles[uploadIndex];
              if (!file) return;
              resolvedAttachments[origIndex] = {
                name: file.name,
                url: file.url,
                path: file.path,
                media_type: file.mediaType || "application/octet-stream",
                size: file.size,
                source: "repo",
              };
              userMessage.attachments[origIndex] = {
                name: file.name,
                size: file.size,
                type: file.mediaType || "application/octet-stream",
                url: file.url,
                previewUrl:
                  file.previewUrl ||
                  file.brokerRawUrl ||
                  userMessage.attachments[origIndex]?.previewUrl ||
                  null,
                path: file.path,
                source: "repo",
              };
            });
          }

          if (contextIndexes.length) {
            state.phase = "preparing";
            state.progress = "Reading attached context files…";
            const contextPayloads = await Promise.all(
              contextIndexes.map((index) =>
                readContextAttachment(attachments[index]),
              ),
            );
            current.signal.throwIfAborted();
            contextIndexes.forEach((origIndex, contextIndex) => {
              const item = contextPayloads[contextIndex];
              resolvedAttachments[origIndex] = item;
              if (userMessage.attachments[origIndex]) {
                userMessage.attachments[origIndex].type = item.media_type;
                userMessage.attachments[origIndex].source = "context";
              }
            });
          }

          preparedAttachments = resolvedAttachments.filter(Boolean);
        }

        // For existing sessions, read current branch files before generation so follow-up turns edit the latest content.
        if (activeSession && !createdForUpload) {
          state.phase = "generating";
          state.progress = "Reading the session files…";
          const currentDraft = await loadDraft(
            activeSession,
            current.signal,
            editor,
          );
          current.signal.throwIfAborted();
          // Never let an old generated draft replace local edits or a discarded buffer.
          if (editor && currentDraft?.activeOutsidePR)
            state.reviewInEditor = true;
          state.draft = state.reviewInEditor
            ? currentDraft
            : pendingDraft || currentDraft;
          state.savedFiles = Object.keys(currentDraft?.files ?? {});
        }

        assistant = reactive({
          id: crypto.randomUUID(),
          role: "assistant",
          text: "",
          streaming: true,
          previewInWorkspace: !session,
          files: [],
          fileStage: "generating",
        });
        state.messages.push(assistant);
        state.phase = "generating";
        state.progress = config.preset.ui.generating;
        let raw = "";
        // New-session turns stream file drafts directly into the temporary FileWorkspace preview.
        const preview = !session;
        state.previewFiles = [];
        const outputFile = config.preset.outputFile;
        const previewPath = () =>
          chatOutputPath(outputFile, state.draft, state.draftIdentity?.id) ||
          outputFile.replace(/^\//, "");
        if (preview && outputFile) {
          const path = previewPath();
          state.previewFiles.push({ path, content: "" });
          assistant.files.push({ path, status: "Generating" });
        }
        const streamsMarkdown =
          config.preset.outputFile &&
          config.preset.output_format === "markdown";
        const activeTools = new Set();
        // Parse partial JSON file boundaries incrementally for live display; publication still waits for the final reply.
        const readDraftChunk = createChatDraftStream(
          (file) => {
            if (preview) updateFile(state.previewFiles, file);
            updateFile(
              assistant.files,
              preview ? { path: file.path, status: file.status } : file,
            );
          },
          preview ? (file) => updateFile(state.previewFiles, file) : null,
        );
        const result = await generate(
          {
            prompt: payload.text.trim(),
            history,
            draft: state.draft,
            draftIdentity: state.draftIdentity,
            model: payload.model,
            branch: activeSession?.branch,
            sessionTitle: activeSession?.title,
            attachments: preparedAttachments,
            onTitle: (identity) => {
              if (current.signal.aborted) return;
              // Update the templated output path as soon as the parallel title request resolves.
              state.draftIdentity = identity;
              if (preview && outputFile && state.previewFiles.length) {
                const path = previewPath();
                state.previewFiles[0].path = path;
                assistant.files[0].path = path;
              }
            },
          },
          (event, data) => {
            if (current.signal.aborted) return;
            if (event === "TEXT_MESSAGE_CONTENT") {
              raw += data.chunk || "";
              // Guard against runaway stream payloads exceeding 2 MB in browser memory.
              if (raw.length > 2_000_000)
                throw new Error(
                  "The response is too large. Request fewer files at a time.",
                );
              if (preview) {
                if (outputFile) state.previewFiles[0].content = raw;
                else readDraftChunk(data.chunk || "");
              } else if (!streamsMarkdown) {
                assistant.text = /^\s*(?:```(?:json)?\s*)?\{/i.test(raw)
                  ? streamedMessage(raw)
                  : raw;
                readDraftChunk(data.chunk || "");
              }
            } else if (
              event === "TOOL_CALL_START" ||
              event === "TOOL_CALL_END"
            ) {
              // Track active SSE tool calls so the UI shows live tool activity while waiting.
              const key = data.toolCallId ?? data.toolName;
              if (event === "TOOL_CALL_START") activeTools.add(key);
              else activeTools.delete(key);
              assistant.activity = activeTools.size ? "Using tools…" : "";
            }
          },
          current.signal,
        );
        current.signal.throwIfAborted();

        // For Markdown outputFile presets, keep the full compiled Markdown in historyText and show a concise preview status in chat.
        if (result.markdown) {
          const storyPath = Object.keys(result.draft?.files || {})[0];
          assistant.text = storyPath
            ? pendingDraft || !preview
              ? `Updated \`${storyPath}\` in preview.`
              : `Draft ready in preview (\`${storyPath}\`).`
            : "Draft ready in preview.";
          assistant.historyText = result.message;
        } else {
          assistant.text = result.message;
        }
        assistant.streaming = false;
        if (result.draftIdentity) state.draftIdentity = result.draftIdentity;
        else if (result.draft?.id)
          state.draftIdentity = {
            id: result.draft.id,
            title: result.draft.title,
          };
        // Clarifications and conversational replies without a file draft finish without triggering publication.
        if (!result.draft) {
          assistant.files = [];
          state.previewFiles = [];
          return;
        }

        const generatedFiles = Object.entries(result.draft.files || {})
          .slice(0, 100)
          .map(([path, content]) => ({
            path,
            content,
            status: "Generated",
          }));
        if (preview) state.previewFiles = generatedFiles;
        assistant.files = preview
          ? generatedFiles.map(({ path, status }) => ({ path, status }))
          : generatedFiles;
        assistant.fileStage = "generated";
        // Local turns never enter pending, so Retry cannot publish a manual draft.
        if (state.reviewInEditor) {
          state.phase = "preparing";
          state.progress = "Preparing editor changes…";
          const files = serializeDraftFiles(
            await prepare(result.draft, current.signal),
          );
          current.signal.throwIfAborted();
          const entries = Object.entries(files).filter(([path]) =>
            Object.hasOwn(state.draft?.files ?? {}, path),
          );
          const updated = await editor.apply(entries, current.signal);
          current.signal.throwIfAborted();
          assistant.fileStage = "review";
          for (const file of assistant.files)
            file.status = updated.includes(file.path)
              ? "Unsaved"
              : "Preview only";
          const note = updated.length
            ? "Review the unsaved changes in the editor. Use Save changes to commit each file."
            : "The suggestion is available in chat only. No files were saved.";
          assistant.text = result.markdown
            ? note
            : [result.message, note].filter(Boolean).join("\n\n");
          state.draft = null;
          return;
        }
        state.draft = result.draft;
        state.pending = result.draft;
        // Preserve any draft PR created earlier in the turn for media uploads so saveMethod publishes to that same branch.
        saveAttempt = saveAttempt.draftSession
          ? {
              draftSession: saveAttempt.draftSession,
              creation: saveAttempt.creation,
              createdForUpload: saveAttempt.createdForUpload,
            }
          : {};
        if (activeSession) state.session = { ...activeSession };
      }

      // Publish immediately when automatic publishing is enabled or when invoked from retryMethod (!payload).
      if (
        state.pending &&
        config.publishing.enabled &&
        (!payload || config.publishing.automatic)
      )
        await saveMethod();
    } catch (cause) {
      if (!state.pending) state.previewFiles = [];
      if (!current.signal.aborted) errorMethod(cause);
    } finally {
      if (assistant) assistant.streaming = false;
      if (controller === current) {
        state.busy = false;
        state.reviewInEditor = false;
        state.phase = "idle";
        state.progress = "";
        controller = null;
      }
    }
  };

  /**
   * Validate prompt length and attached media files before starting a new
   * generation turn; leaves overlong or invalid messages in the composer.
   *
   * @param {{ text: string, model?: string, attachments?: File[] }} payload - User message text, selected model, and attachments.
   * @param {Object | null} [session] - Active PR session when sending inside an existing session workspace.
   * @param {object} [editor] - Editor context for this turn only.
   * @returns {boolean} True if validation passed and the turn started, false if rejected.
   */
  const sendMethod = (payload, session, editor) => {
    if (!config.enabled) return false;
    if (state.busy || !payload.text?.trim() || (session && !session.canEdit))
      return false;

    // Require the user to reconcile an uncertain previous broker write via Retry before starting a new turn.
    if (state.pending && saveAttempt.requested) {
      state.error = "Retry saving the draft before starting another request.";
      return false;
    }

    try {
      // Enforce the backend's 400-char non-URL / 1000-char total prompt perimeter and media-upload constraints.
      buildChatPrompt(payload.text, config);
      if (payload.attachments?.length) {
        validateMediaFiles(
          payload.attachments,
          mediaConfig || getMediaUploadConfig(),
        );
      }
    } catch (cause) {
      state.error = cause.message;
      return false;
    }

    // Start a new generation, retaining any already-created PR after a failed save.
    void runMethod(payload, session, editor);
    return true;
  };

  /**
   * Retry preparing and publishing a pending AI draft after a failed or manual
   * save without re-running LLM generation.
   *
   * @returns {void}
   */
  const retryMethod = () => {
    if (!state.busy && state.pending) void runMethod();
  };

  /**
   * Abort an in-flight generation or file-preparation request before broker
   * saving begins, marking any partial file cards as stopped.
   *
   * @returns {boolean} True if cancelled, or false when a broker save is already in progress.
   */
  const cancelMethod = () => {
    // Do not abort once the broker write is in flight so we avoid leaving an untracked partial PR commit.
    if (state.phase === "saving") return false;
    controller?.abort();
    if (state.busy && assistant?.files?.length) assistant.fileStage = "stopped";
    if (state.busy)
      state.messages.push({
        id: crypto.randomUUID(),
        role: "assistant",
        text: "Stopped. No new files were saved.",
      });
    return true;
  };

  return { state, sendMethod, retryMethod, cancelMethod };
}
