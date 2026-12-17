/**
 * Resolve the active chat deployment configuration from `gitClerkConfig.chat`,
 * merging one configured preset, backend settings, feature flags, and UI copy
 * with generic defaults at call time.
 *
 * @param {typeof globalThis} [root=globalThis] - Global object supplying `gitClerkConfig`.
 * @returns {Object} Normalized chat configuration with `enabled`, `backend`, `features`, `publishing`, and `preset`.
 */
// One deployment selects one preset. Read config at call/setup time, after config-v2.js.
export function getChatConfig(root = globalThis) {
  const chat = root.gitClerkConfig?.chat || {};
  const preset = chat.preset || {};

  return {
    enabled: chat.enabled ?? true,
    backend: {
      // Strip trailing slashes so endpoint paths can be appended consistently.
      baseUrl: (chat.backend?.baseUrl ?? "http://localhost:8000").replace(
        /\/+$/,
        "",
      ),
      stream: chat.backend?.stream ?? true,
    },
    features: {
      attachments: false,
      modelSelector: false,
      manualSessionCreation: true,
      ...chat.features,
    },
    publishing: {
      enabled: true,
      automatic: true,
      updateExistingSession: true,
      prTitle: preset.prTitle ?? "<title> (<username>)",
      prBody:
        preset.prBody ??
        "## Summary\n\nDraft changes prepared in Git Clerk.\n\n## Notes\n\n- Review the modified files and metadata before merging.\n- Automated schema validation has not been performed.",
      ...chat.publishing,
    },
    preset: {
      projectId: undefined,
      profile: "chat",
      output_format: "text_and_a2ui",
      promptInstructions: "Create or edit complete repository files",
      fileExample: { "relative/path": "complete file text" },
      outputFile: null,
      models: [
        {
          label: "Auto",
          value: "",
          description: "Use the backend's default model",
        },
      ],
      ...preset,
      context: {
        extensions: [],
        inputField: null,
        ...preset.context,
      },
      ui: {
        assistantName: "Git Clerk",
        heading: "What would you like to change?",
        description: "",
        placeholder: "Describe a change to your repository…",
        followUpPlaceholder: "Ask for another change…",
        sessionTitle: "New session",
        welcome:
          "What would you like to edit or add? Tell me what you have in mind, or explore the current changes below.",
        readOnlyWelcome:
          "This session is read-only. You can explore its files and review the current session below.",
        generating: "Preparing your changes…",
        // Select footer copy that matches whether draft publishing is disabled, manual, or automatic.
        footer:
          chat.publishing?.enabled === false
            ? "Chat stays in this app session."
            : chat.publishing?.automatic === false
              ? "Review the generated files, then save your draft."
              : "Files are saved to a draft session. Chat stays in this app session.",
        disabledMessage: "AI chat is disabled for this instance.",
        suggestions: [],
        ...preset.ui,
        panelTitle: "AI Assistant",
      },
    },
  };
}

/**
 * Build a serialized cache key that isolates stored chat conversations by
 * backend URL, project ID, profile, output format, instructions, and context rules.
 *
 * @param {Object} [config=getChatConfig()] - Resolved chat configuration to fingerprint.
 * @returns {string} JSON array string uniquely identifying the active chat preset scope.
 */
export function chatScopeKey(config = getChatConfig()) {
  return JSON.stringify([
    config.backend.baseUrl,
    config.preset.projectId,
    config.preset.profile,
    config.preset.output_format,
    config.preset.promptInstructions,
    config.preset.fileExample,
    config.preset.context,
    config.preset.outputFile,
  ]);
}

/**
 * Check whether a repository file path should be included in follow-up chat
 * draft context based on the preset's configured file extensions.
 *
 * @param {string} path - Repository-relative file path to test.
 * @param {Object} [config=getChatConfig()] - Resolved chat configuration with `preset.context.extensions`.
 * @returns {boolean} True when no extension filter is set or the path matches an allowed suffix.
 */
export function chatContextIncludes(path, config = getChatConfig()) {
  const extensions = config.preset.context.extensions;

  // Include all changed files when the preset leaves extensions empty.
  return (
    !extensions.length ||
    extensions.some((extension) =>
      path.toLowerCase().endsWith(extension.toLowerCase()),
    )
  );
}

/**
 * Parse a file's text as JSON for structured draft context when it has a `.json`
 * extension, falling back to raw text if parsing fails.
 *
 * @param {string} text - Raw file content read from the session branch.
 * @param {string} path - Repository-relative file path used to detect `.json` files.
 * @returns {unknown} Parsed JSON value for valid `.json` files, otherwise the original string.
 */
export function chatContextContent(text, path) {
  if (path.toLowerCase().endsWith(".json")) {
    try {
      return JSON.parse(text);
    } catch {
      /* Preserve incomplete JSON as source text. */
    }
  }

  return text;
}

const DEFAULT_MEDIA_MAX_FILE_SIZE = 25 * 1024 * 1024;
const DEFAULT_MEDIA_MAX_FILES = 10;

/**
 * Resolve media and attachment upload settings from `gitClerkConfig.mediaUpload`,
 * inheriting attachment enablement from `chat.features.attachments` when unset.
 *
 * @param {typeof globalThis} [root=globalThis] - Global object supplying `gitClerkConfig`.
 * @returns {Object} Normalized media-upload config with `enabled`, `target`, `path`, size/count limits, and custom upload hooks.
 */
export function getMediaUploadConfig(root = globalThis) {
  const config = root.gitClerkConfig || {};
  const mediaUpload = config.mediaUpload || {};
  const chatAttachments = config.chat?.features?.attachments ?? false;

  return {
    enabled: mediaUpload.enabled ?? chatAttachments,
    target: mediaUpload.target ?? "repo",
    // Normalize the target directory path without leading or trailing slashes.
    path: String(mediaUpload.path ?? "assets").replace(/^\/+|\/+$/g, ""),
    maxFileSize:
      typeof mediaUpload.maxFileSize === "number" && mediaUpload.maxFileSize > 0
        ? mediaUpload.maxFileSize
        : DEFAULT_MEDIA_MAX_FILE_SIZE,
    maxFiles:
      typeof mediaUpload.maxFiles === "number" && mediaUpload.maxFiles > 0
        ? mediaUpload.maxFiles
        : DEFAULT_MEDIA_MAX_FILES,
    urlTemplate: mediaUpload.urlTemplate ?? null,
    bucket: mediaUpload.bucket || null,
    customUpload:
      typeof mediaUpload.customUpload === "function"
        ? mediaUpload.customUpload
        : null,
  };
}
