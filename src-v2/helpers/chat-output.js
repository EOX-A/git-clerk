import slugify from "slugify";
import { matchesFilePath } from "./file-editor.js";

/**
 * Derive a clean human-readable title and a unique `<slug>-<8-char-uuid>` draft ID
 * from the first non-empty candidate string after stripping frontmatter, HTML, and Markdown formatting.
 *
 * @param {...(string | null | undefined)} titles - Ordered candidate title strings to inspect.
 * @returns {{ title: string, id: string } | null} Normalized draft identity, or `null` if no usable title is found.
 */
export function chatDraftIdentity(...titles) {
  // Strip YAML frontmatter, HTML comments/tags, Markdown heading markers, and surrounding quotes from candidates.
  const title = titles
    .filter((value) => typeof value === "string")
    .map((value) =>
      value
        .trim()
        .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "")
        .replace(/<!--[\s\S]*?-->/g, " ")
        .replace(/<!--[\s\S]*$/g, " ")
        .replace(/<[^>]*>/g, " ")
        .trim()
        .split(/\r?\n/, 1)[0]
        .replace(/^#{1,6}\s+/, "")
        .replace(/^["'`*“‘]+|["'`*”’]+$/g, "")
        .replace(/\s+/g, " ")
        .slice(0, 100)
        .trim(),
    )
    .find(Boolean);
  if (!title) return null;

  // Build a URL/branch-safe lowercase slug and append a short random suffix to avoid collisions.
  const slug =
    slugify(title, { lower: true, strict: true })
      .replace(/-+/g, "-")
      .slice(0, 100)
      .replace(/^-|-$/g, "") || "draft";

  return { title, id: `${slug}-${crypto.randomUUID().slice(0, 8)}` };
}

/**
 * Resolve a preset's `outputFile` path template (which may include `<id>`) against
 * an existing session draft or a newly generated draft ID, reusing any single matching PR file.
 *
 * @param {string | null | undefined} template - Configured `outputFile` path template.
 * @param {{ id?: string, activePath?: string, files?: Record<string, unknown> } | null | undefined} draft - Current session draft with existing file map.
 * @param {string} [id=draft?.id] - Candidate draft slug ID to substitute for `<id>`.
 * @returns {string | null} Resolved workspace-relative file path, or `null` when unset or unresolved; throws if ambiguous.
 */
export function chatOutputPath(template, draft, id = draft?.id) {
  if (!template) return null;
  const path = template.replace(/^\//, "");
  if (!path.includes("<id>")) return path;

  // An open repository story may predate the naming template for new stories.
  const active = draft?.activePath;
  if (
    active &&
    Object.hasOwn(draft.files ?? {}, active) &&
    (matchesFilePath(active, path) ||
      (path.endsWith(".md") && active.toLowerCase().endsWith(".md")))
  )
    return active;

  // Substitute `<id>` only when the ID is a clean lowercase kebab-case slug.
  const resolved =
    typeof id === "string" &&
    id === id.trim() &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
      ? path.replaceAll("<id>", id)
      : null;

  const existing = Object.keys(draft?.files || {}).filter((file) =>
    matchesFilePath(file, path),
  );

  // Use the exact draft file first, or keep the one already in this PR.
  if (existing.includes(resolved)) return resolved;
  if (existing.length === 1) return existing[0];
  if (existing.length > 1)
    throw new Error(
      "More than one file in this session matches the chat output path. Edit the intended file directly.",
    );

  return resolved;
}

/**
 * Format a pull request title from the configured template (`<title>`, `<username>`, `<id>`),
 * truncating the draft title so the rendered PR title fits within Git providers' 256-character limit.
 *
 * @param {string} template - Configured PR title template string.
 * @param {{ title: string, id?: string }} draft - Draft descriptor supplying `title` and optional `id`.
 * @param {string} username - Active Git author username.
 * @returns {string} Rendered and length-bounded PR title string.
 */
export function chatPrTitle(template, draft, username) {
  const render = (title) =>
    template.replace(
      /<(title|username|id)>/g,
      (_, key) => ({ title, username, id: draft.id })[key] ?? "",
    );

  // Leave room for the configured prefix and username within the PR limit.
  const titleCount = template.split("<title>").length - 1;
  const available = Math.max(
    0,
    Math.floor((256 - render("").length) / (titleCount || 1)),
  );

  return render(draft.title.trim().slice(0, available).trim()).trim();
}
