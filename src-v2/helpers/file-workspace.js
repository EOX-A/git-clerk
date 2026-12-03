import { matchFileSchema } from "./file-editor.js";

export const FILE_STATUS = {
  added: {
    label: "Added",
    letter: "A",
    color: "text-add-fg",
    icon: "file-plus",
  },
  removed: {
    label: "Deleted",
    letter: "D",
    color: "text-del-fg",
    icon: "file-minus",
  },
  modified: {
    label: "Modified",
    letter: "M",
    color: "text-warn",
    icon: "file-diff",
  },
  renamed: {
    label: "Renamed",
    letter: "R",
    color: "text-primary",
    icon: "file-diff",
  },
  copied: {
    label: "Copied",
    letter: "C",
    color: "text-add-fg",
    icon: "file-plus",
  },
  changed: {
    label: "Changed",
    letter: "M",
    color: "text-warn",
    icon: "file-diff",
  },
  unchanged: {
    label: "Unchanged",
    letter: "",
    color: "text-muted",
    icon: "file",
  },
};

/**
 * Extract the base filename segment after the final `/` in a repository path.
 *
 * @param {string} path - Repository-relative file path.
 * @returns {string} Base filename without directory segments.
 */
export function fileName(path) {
  return path.split("/").pop();
}

/**
 * Extract the parent directory prefix (including its trailing `/`) from a
 * repository path, or `""` for root-level files.
 *
 * @param {string} path - Repository-relative file path.
 * @returns {string} Directory prefix ending with `/`, or `""` when at the repository root.
 */
export function fileDirectory(path) {
  return path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
}

/**
 * Create a workspace tab descriptor keyed by its repository-relative file path.
 *
 * @param {string} path - Repository-relative file path.
 * @returns {{ id: string, path: string }} File tab descriptor object.
 */
export function fileTab(path) {
  return { id: path, path };
}

/**
 * Build initial workspace tabs from changed PR files, promoting the first file
 * that matches a configured `schemaMap` entry to the front while preserving order for the rest.
 *
 * @param {Array<{ path: string }>} files - Changed file descriptors returned for the session.
 * @param {typeof globalThis} [root=globalThis] - Global object supplying `schemaMap` or `gitClerkConfig`.
 * @returns {Array<{ id: string, path: string }>} Ordered list of initial file tabs.
 */
export function changedFileTabs(files, root = globalThis) {
  const tabs = files.map(({ path }) => fileTab(path));
  // Open the first schema-backed file tab first so structured editors/previews appear immediately.
  const priority = tabs.findIndex(({ path }) => matchFileSchema(path, root));
  if (priority > 0) tabs.unshift(...tabs.splice(priority, 1));
  return tabs;
}

/**
 * Remove a tab by `id` and select the nearest remaining neighbor when the closed
 * tab was currently active.
 *
 * @param {Array<{ id: string, path: string }>} tabs - Current open workspace tabs.
 * @param {string | null} activeID - ID of the currently active tab.
 * @param {string} id - ID of the tab to close.
 * @returns {{ tabs: Array<{ id: string, path: string }>, activeID: string | null }} Updated tab list and next active tab ID.
 */
export function closeFileTab(tabs, activeID, id) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return { tabs, activeID };

  const remaining = tabs.filter((tab) => tab.id !== id);
  return {
    tabs: remaining,
    activeID:
      activeID === id
        ? remaining[Math.min(index, remaining.length - 1)]?.id || null
        : activeID,
  };
}

/**
 * Handle keyboard undo (`Ctrl/Cmd+Z`) and redo (`Ctrl/Cmd+Shift+Z` or `Ctrl+Y`)
 * shortcuts for the active file document, stopping propagation when consumed.
 *
 * @param {KeyboardEvent} event - Keydown event captured in the file editor workspace.
 * @param {(delta: -1 | 1) => boolean} onHistory - Callback applying undo (`-1`) or redo (`1`); returns true if history moved.
 * @returns {void}
 */
export function handleFileHistoryShortcut(event, onHistory) {
  // Ignore already-handled events, IME composition, Alt combinations, or chords pressing both Ctrl and Meta.
  if (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    event.ctrlKey === event.metaKey
  )
    return;

  const key = event.key.toLowerCase();
  const undo = key === "z" && !event.shiftKey;
  const redo =
    (key === "z" && event.shiftKey) ||
    (key === "y" && event.ctrlKey && !event.shiftKey);
  if ((!undo && !redo) || !onHistory(undo ? -1 : 1)) return;

  event.preventDefault();
  event.stopPropagation();
}
