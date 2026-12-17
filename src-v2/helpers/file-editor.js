/**
 * Test whether a file path matches a schema path template where `<placeholder>`
 * tokens match any single non-slash path segment and all other characters are literal.
 *
 * @param {string} path - File path to test (with or without a leading slash, matching `template`).
 * @param {string} template - Schema path pattern possibly containing `<placeholder>` segments.
 * @returns {boolean} True when `path` matches `template` across all segments.
 */
export function matchesFilePath(path, template) {
  // Paths are literal except for single-segment <placeholders>.
  const pattern = template
    .split(/(<[^>]+>)/g)
    .map((part) =>
      /^<[^>]+>$/.test(part)
        ? "[^/]+"
        : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");

  return new RegExp(`^${pattern}$`).test(path);
}

/**
 * Find the first configured `schemaMap` entry matching a repository-relative
 * file path, giving legacy `globalThis.schemaMap` precedence over `gitClerkConfig.schemaMap`.
 *
 * @param {string} path - Repository-relative file path without a leading slash.
 * @param {typeof globalThis} [root=globalThis] - Global object supplying `schemaMap` or `gitClerkConfig`.
 * @returns {Object | undefined} Matching schema descriptor from `schemaMap`, or `undefined` if unmatched.
 */
export function matchFileSchema(path, root = globalThis) {
  const config = root.gitClerkConfig || {};
  const schemas = root.schemaMap || config.schemaMap || [];
  return schemas.find((item) => matchesFilePath(`/${path}`, item.path));
}

/**
 * Resolve the manual editor configuration for a file path, cloning any inline
 * JSON Schema and collecting custom editor interfaces and dynamic enum generators.
 *
 * @param {string} path - Repository-relative file path to configure.
 * @param {typeof globalThis} [root=globalThis] - Global object supplying runtime editor configuration.
 * @returns {{ meta: Object | null, interfaces: Array<any>, generateEnums: Function | undefined }} Resolved schema metadata, custom interfaces, and enum hook.
 */
// Match v1's runtime schema/preview contracts without importing its application state.
export function fileConfiguration(path, root = globalThis) {
  const config = root.gitClerkConfig || {};
  const match = matchFileSchema(path, root);

  return {
    meta: match
      ? {
          ...match,
          // Deep-clone inline schemas so per-file dynamic enum mutations never pollute global config.
          schema: match.schema ? structuredClone(match.schema) : null,
        }
      : null,
    interfaces: Object.values(
      root.customEditorInterfaces || config.customEditorInterfaces || {},
    ),
    generateEnums: root.generateEnums || config.generateEnums,
  };
}

/**
 * Adapt a v2 session object to the legacy v1 GitHub PR shape (`head.sha`,
 * `head.ref`, `head.repo`, `base.repo`) expected by `generateEnums` and custom save hooks.
 *
 * @param {Object} session - Normalized v2 session object.
 * @returns {Object} Session object augmented with v1-compatible `head` and `base` nested structures.
 */
export function legacySession(session) {
  return {
    ...session,
    head: {
      sha: session.headSha,
      ref: session.branch,
      repo: { name: session.headRepo, owner: { login: session.headOwner } },
    },
    base: { repo: { name: session.repo, owner: { login: session.owner } } },
  };
}

/**
 * Restore the original file's CRLF or CR line-ending style when a browser
 * editor or form normalizes unchanged or edited text to `\n`.
 *
 * @param {string} text - Current editor text (potentially normalized to LF by the DOM).
 * @param {string} savedText - Last saved text from the repository containing original line endings.
 * @returns {string} Text with original uniform line endings preserved, or `text` if mixed/unchanged.
 */
// Browser editors can echo LF even when the repository file uses CRLF.
export function preserveEditorLineEndings(text, savedText) {
  if (text === savedText || !savedText.includes("\r")) return text;
  const normalized = text.replace(/\r\n?/g, "\n");
  if (normalized === savedText.replace(/\r\n?/g, "\n")) return savedText;

  // Reapply the saved line ending only when the original file used a single consistent delimiter.
  const ending = savedText.match(/\r\n|\r|\n/)[0];
  return !/[\r\n]/.test(savedText.split(ending).join(""))
    ? normalized.replace(/\n/g, ending)
    : text;
}

/**
 * Convert raw file text into the value object expected by `eox-jsonform`,
 * wrapping plain text in `{ [meta.output]: text }` when `output` is configured.
 *
 * @param {string} text - Raw file content string.
 * @param {{ output?: string } | null | undefined} meta - Schema descriptor for the file.
 * @returns {Object} Parsed JSON object or wrapped `{ [output]: text }` form value.
 */
export function formValue(text, meta) {
  if (meta?.output) return { [meta.output]: text };
  return JSON.parse(text);
}

/**
 * Serialize an `eox-jsonform` value back to file text, unwrapping `meta.output`
 * fields or preserving the original JSON formatting and indentation when semantically unchanged.
 *
 * @param {Record<string, any>} value - Current value emitted by `eox-jsonform`.
 * @param {{ output?: string } | null | undefined} meta - Schema descriptor for the file.
 * @param {string} original - Previous file text used to preserve formatting, indentation, and trailing newline.
 * @returns {string} Serialized file text ready to store in the document draft.
 */
export function formText(value, meta, original) {
  if (meta?.output)
    return typeof value[meta.output] === "string"
      ? value[meta.output]
      : JSON.stringify(value[meta.output], null, 2) + "\n";

  // Opening a form must not dirty a file just by reformatting unchanged JSON.
  try {
    if (JSON.stringify(JSON.parse(original)) === JSON.stringify(value))
      return original;
  } catch {
    /* Source may be invalid JSON until repaired. */
  }

  // Match the file's existing indentation width and trailing newline convention.
  const indent = original.match(/\n([\t ]+)\S/)?.[1] || "  ";
  return (
    JSON.stringify(value, null, indent) + (original.endsWith("\n") ? "\n" : "")
  );
}

/**
 * Determine the default editing pane mode when opening a file: preview-only
 * (`"none"`) when a preview URL is available, or `"source"` otherwise.
 *
 * @param {string | boolean | null | undefined} preview - Truthy when the file has an active preview pane.
 * @returns {"none" | "source"} Initial editing mode for the file document.
 */
export function initialFileMode(preview) {
  return preview ? "none" : "source";
}

/**
 * Compute the next editing pane mode when toggling an editor tab, collapsing back
 * to preview-only (`"none"`) only when a preview pane is present.
 *
 * @param {string} current - Currently active editing mode (`"none"`, `"editor"`, `"source"`, or `"diff"`).
 * @param {string} next - Target editing mode clicked by the user.
 * @param {string | boolean | null | undefined} preview - Truthy when the file has an active preview pane.
 * @returns {string} Next active editing mode.
 */
export function toggleFileMode(current, next, preview) {
  return current === next && preview ? "none" : next;
}

/**
 * Resolve and validate a configured preview URL against a base URL, allowing
 * only `http:` and `https:` protocols.
 *
 * @param {string | null | undefined} value - Raw preview URL or relative path from schema config.
 * @param {string} base - Base document URL used to resolve relative preview paths.
 * @returns {string | null} Resolved HTTP(S) preview URL, or `null` if absent or invalid.
 */
export function previewAddress(value, base) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Resolve the preview iframe URL for a file, preferring an explicit schema
 * preview URL and falling back to `default-preview.html` for supported media/PDF types.
 *
 * @param {string | null | undefined} configured - Schema-configured preview URL, if any.
 * @param {string | null | undefined} mediaType - Detected media or PDF category for built-in previewing.
 * @param {string} appBase - Base path of the running application.
 * @param {string} pageUrl - Current window location href used to resolve relative URLs.
 * @returns {string | null} Full HTTP(S) URL for the preview iframe, or `null` when no preview applies.
 */
export function filePreviewAddress(configured, mediaType, appBase, pageUrl) {
  if (configured) return previewAddress(configured, pageUrl);
  return mediaType
    ? new URL(`${appBase}/default-preview.html`, pageUrl).href
    : null;
}

/**
 * Parse a unified Git diff patch string into line descriptors with hunk headers,
 * additions, deletions, context lines, and old/new line numbers.
 *
 * @param {string} patch - Unified diff text returned by the Git broker.
 * @returns {Array<{ text: string, type: "hunk" | "add" | "delete" | "context" | "note", oldLine?: number, newLine?: number }>} Annotated diff lines for rendering.
 */
export function parseDiff(patch) {
  let oldLine = 0,
    newLine = 0;

  return patch.split("\n").map((text) => {
    const hunk = text.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunk) {
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      return { text, type: "hunk" };
    }
    if (text.startsWith("+")) return { text, type: "add", newLine: newLine++ };
    if (text.startsWith("-"))
      return { text, type: "delete", oldLine: oldLine++ };
    if (text.startsWith(" "))
      return { text, type: "context", oldLine: oldLine++, newLine: newLine++ };
    return { text, type: "note" };
  });
}

/**
 * Tokenize source text by file extension (`.json`, `.md`/`.markdown`, or generic
 * code) into colored spans for the lightweight syntax-highlighted source editor overlay.
 *
 * @param {string} text - Raw source code or document text to highlight.
 * @param {string} path - File path used to select JSON, Markdown, or default lexical rules.
 * @returns {Array<{ text: string, color: string }>} Sequence of text segments paired with Tailwind syntax color classes.
 */
export function sourceTokens(text, path) {
  const json = /\.json$/i.test(path);
  const markdown = /\.(md|markdown)$/i.test(path);
  const pattern = json
    ? /("(?:\\.|[^"\\])*"\s*:)|("(?:\\.|[^"\\])*")|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)|([{}[\],:])/g
    : markdown
      ? /(^#{1,6} .*$)|(\*\*[^*]+\*\*|`[^`]+`)|(^>.*$)/gm
      : /(\/\/[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(const|let|return|function|import|export|if|else|await|async|true|false|null)\b/g;

  const tokens = [];
  let end = 0;

  for (const match of text.matchAll(pattern)) {
    if (match.index > end)
      tokens.push({ text: text.slice(end, match.index), color: "text-text" });
    const color = json
      ? match[1]
        ? "text-syn-key"
        : match[2]
          ? "text-syn-str"
          : match[3]
            ? "text-syn-kw"
            : match[4]
              ? "text-syn-num"
              : "text-syn-punc"
      : match[1]
        ? "text-syn-key"
        : match[2]
          ? "text-syn-str"
          : "text-syn-kw";
    tokens.push({ text: match[0], color });
    end = match.index + match[0].length;
  }

  // Append a trailing newline so the highlighted backdrop height stays aligned with a trailing empty line in the textarea.
  tokens.push({ text: text.slice(end) + "\n", color: "text-text" });
  return tokens;
}

/**
 * Build the external provider URL for viewing a file or its PR diff tab on
 * GitHub, GitLab, or Forgejo.
 *
 * @param {Object} session - Active session descriptor with `provider`, `url`, and `repositoryUrl`.
 * @param {string} path - Repository-relative file path.
 * @param {{ diff?: boolean, removed?: boolean, headSha?: string } | null | undefined} doc - Loaded file document state.
 * @param {{ status?: string } | null | undefined} changed - Changed-file metadata entry from the session list.
 * @returns {string | null} External provider URL for the file or PR diff page, or `null` if unavailable.
 */
export function fileRepositoryUrl(session, path, doc, changed) {
  const provider = session.provider || "github";
  // Deleted files or active diff views link to the PR's changed-files tab on the provider.
  if (doc?.diff || changed?.status === "removed")
    return session.url
      ? `${session.url}/${provider === "gitlab" ? "diffs" : "files"}`
      : null;

  return repositoryFilePermalink(session, path, doc) || session.url || null;
}

/**
 * Construct a provider-specific blob permalink (`blob/<ref>`, `-/blob/<ref>`, or
 * `src/commit|branch/<ref>`) for a file at the session head or base revision.
 *
 * @param {Object} session - Active session descriptor containing repository URL, provider, and branch/SHA fields.
 * @param {string} path - Repository-relative file path.
 * @param {{ removed?: boolean, headSha?: string } | null | undefined} [doc] - Optional file document state indicating whether the file was removed.
 * @returns {string | null} Direct provider blob URL for the file, or `null` when repository or revision info is missing.
 */
export function repositoryFilePermalink(session, path, doc) {
  if (!session?.repositoryUrl || !path) return null;
  // Removed files only exist at the base revision; existing files use the latest known head SHA or branch.
  const sha = doc?.removed ? session.baseSha : doc?.headSha || session.headSha;
  const revision = sha || (doc?.removed ? session.baseBranch : session.branch);
  if (!revision) return null;

  const ref = encodeURIComponent(revision);
  const file = path.split("/").map(encodeURIComponent).join("/");
  const route =
    {
      gitlab: `-/blob/${ref}`,
      forgejo: `src/${sha ? "commit" : "branch"}/${ref}`,
    }[session.provider] || `blob/${ref}`;

  return `${session.repositoryUrl.replace(/\/$/, "")}/${route}/${file}`;
}
