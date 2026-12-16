import { session, commit } from "./changes.js";
import { schemaMap, project, contents } from "./tabs.js";
import added from "./added-file.json";

export const plain = {
  path: "notes/field log.txt",
  text: "Station Å\nLow tide",
};
export const unknown = {
  path: "instruments/calibration.xyz",
  text: "Depth=17",
};
export const markdown = {
  path: "reports/coast.md",
  text: "# Coast\n\nLow tide\n",
};
export const catalogue = { path: project, text: contents[project] };
export const narrative = {
  path: "stories/ocean.md",
  text: "# Ocean\r\n\r\nHigh tide\r\n",
};
export const binary = { path: "data/sample.bin", content: "QQBC", size: 3 };
export const invalid = { path: "data/broken.txt", content: "/w==", size: 1 };
export const oversized = {
  path: "data/large.txt",
  content: "",
  size: 1024 * 1024 + 1,
};

export const storySchema = {
  title: "Story",
  type: "object",
  properties: { Story: { type: "string", format: "textarea" } },
};
export const schemas = [
  ...schemaMap,
  {
    path: "/stories/<id>.md",
    output: "Story",
    schema: storySchema,
    preview: "/narrative-preview.html",
  },
];

export const reportSchema = {
  path: "/reports/<id>.md",
  output: "Story",
  url: "/schemas/story.json",
  preview: "/narrative-preview.html",
};

/**
 * Build a Git broker file response for text or an explicit binary payload.
 * @param {object} file - Source file with either text or base64 data.
 * @param {string} [sha] - Blob identifier for this version.
 * @returns {object} File payload with byte size and base64 content.
 */
export function editorBlob(file, sha = `blob-${file.path}`) {
  const bytes = new TextEncoder().encode(file.text ?? "");
  return {
    path: file.path,
    sha,
    encoding: "base64",
    size: file.size ?? bytes.length,
    content: file.content ?? btoa(String.fromCharCode(...bytes)),
  };
}

/**
 * Supply the initial PR data and a receipt for one expected file edit.
 * @param {object[]} files - Documents listed in the workspace.
 * @param {object} [edit] - Path and expected text after a successful save.
 * @returns {object} Synthetic broker responses for both revisions.
 */
export function editorWorkspace(files, edit) {
  const saved = edit && editorBlob(edit, "edited-blob");
  return {
    details: { ...session, changed_files: files.length },
    changes: { files: files.map(({ path }) => ({ ...added, filename: path })) },
    blobs: Object.fromEntries(
      files.map((file) => [file.path, editorBlob(file)]),
    ),
    saved,
    receipt: saved && {
      ...commit,
      files_committed: [{ path: saved.path, sha: saved.sha }],
    },
  };
}
