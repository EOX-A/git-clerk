import { publishChatFiles } from "./chat-publish.js";
import {
  generateChatTest,
  generatePresetTest,
  generateSessionTitle,
  streamChat,
} from "./agentic.js";
import { createDraftSession, createSession } from "./session-create.js";
import { uploadMediaFiles } from "./media-upload.js";
import {
  fileContent,
  saveFileContent,
  deleteFileContent,
  fileDiff,
} from "./file-content.js";
import {
  createBranchFile,
  renameBranchFile,
  removeBranchFile,
} from "./file-operations.js";
export { branchFilePath } from "./file-operations.js";
import { initGitBroker } from "./git-broker.js";
import { sessionsList, sessionDetails } from "./session.js";
import { updateSession } from "./session-actions.js";
import { sessionFiles, branchDirectory } from "./file.js";
import useGitStore from "@/stores/git.js";
import {
  chatContextIncludes,
  chatContextContent,
} from "@/helpers/chat-config.js";

/**
 * Initialize the Git broker connection using the Pinia Git store's active
 * configuration and store the resulting repository/user context.
 *
 * @returns {Promise<void>} Resolves once the broker repository metadata is loaded into the store.
 */
export async function connectGitBroker() {
  const store = useGitStore();
  store.setContext(await initGitBroker(store.config));
}

/**
 * Fetch a page of pull request sessions from the Git broker using the active
 * store context.
 *
 * @param {number | null} [after=null] - 1-based page cursor to fetch; defaults to the first page.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<{ data: Array<Object>, pageInfo: { hasNextPage: boolean, endCursor: number | null } }>} Mapped session rows and pagination cursor info.
 */
export function getSessionsList(after = null, signal) {
  return sessionsList(useGitStore().context, after, signal);
}

/**
 * Fetch full details for a single pull request session by PR number.
 *
 * @param {number | string} number - Pull request number to load.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} Normalized session object marked with `hasDetails: true`.
 */
export function getSessionDetails(number, signal) {
  return sessionDetails(useGitStore().context, number, signal);
}

/**
 * Perform a management action (`rename`, `review`, `delete`, `close`, or `reopen`)
 * on a pull request session.
 *
 * @param {number | string} number - Pull request number to update.
 * @param {"rename" | "review" | "delete" | "close" | "reopen"} action - Session action to execute.
 * @param {string | Object} [value] - Action payload such as a new title or review message.
 * @returns {Promise<void>} Resolves when the broker action completes; throws on permission or HTTP errors.
 */
export function updateSessionDetails(number, action, value) {
  return updateSession(useGitStore().context, number, action, value);
}

/**
 * List changed files for a pull request session through the Git broker.
 *
 * @param {Object} session - Target session object containing PR `number` and `changedFiles`.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<{ files: Array<Object>, incomplete: boolean }>} Normalized changed-file entries and completeness flag.
 */
export function getSessionFiles(session, signal) {
  return sessionFiles(useGitStore().context, session, signal);
}

/**
 * List directory entries on a session branch at the specified relative path.
 *
 * @param {Object} session - Active session object providing the branch or head SHA ref.
 * @param {string} [path] - Workspace-relative directory path to list.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Array<Object>>} Sorted directory and file tree entries.
 */
export function getBranchDirectory(session, path, signal) {
  return branchDirectory(useGitStore().context, session, path, signal);
}

/**
 * Read a file's content and blob metadata at the session's head reference.
 *
 * @param {Object} session - Active session object providing the branch or head SHA ref.
 * @param {string} path - Workspace-relative file path to read.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} File descriptor containing decoded `text`, `sha`, `size`, or binary/unavailable flags.
 */
export function getFileContent(session, path, signal) {
  return fileContent(useGitStore().context, session, path, signal);
}

/**
 * Commit updated text content for a single file on the session branch after
 * verifying that its current blob SHA matches the expected `sha`.
 *
 * @param {Object} session - Editable session object to commit against.
 * @param {string} path - Workspace-relative file path to write.
 * @param {string} text - Serialized UTF-8 file content to commit.
 * @param {string} [sha] - Expected blob SHA for conflict detection.
 * @returns {Promise<Object>} Updated file content descriptor and commit metadata.
 */
export function saveFile(session, path, text, sha) {
  return saveFileContent(useGitStore().context, session, path, text, sha);
}

/**
 * Delete a file from the session branch after checking its current blob SHA.
 *
 * @param {Object} session - Editable session object to commit against.
 * @param {string} path - Workspace-relative file path to delete.
 * @param {string} [sha] - Expected blob SHA for conflict detection.
 * @returns {Promise<Object>} Broker publish result for the deletion commit.
 */
export function deleteFile(session, path, sha) {
  return deleteFileContent(useGitStore().context, session, path, sha);
}

/**
 * Create a new file in the session branch initialized from a matching schema
 * default or empty content.
 *
 * @param {Object} session - Editable session object to create the file in.
 * @param {string} path - Workspace-relative file path to create.
 * @returns {Promise<{ path: string, commitSha: string | null }>} Normalized created path and resulting commit SHA.
 */
export function createFileInSession(session, path) {
  return createBranchFile(useGitStore().context, session, path);
}

/**
 * Rename or move a text file on the session branch by committing a verified
 * copy at `destination` before deleting `path`.
 *
 * @param {Object} session - Editable session object to modify.
 * @param {string} path - Existing workspace-relative file path.
 * @param {string} destination - Target workspace-relative file path.
 * @param {string} [sha] - Expected source blob SHA for conflict detection.
 * @returns {Promise<{ from: string, path: string, commitSha: string | null }>} Source path, new destination path, and resulting commit SHA.
 */
export function renameFileInSession(session, path, destination, sha) {
  return renameBranchFile(
    useGitStore().context,
    session,
    path,
    destination,
    sha,
  );
}

/**
 * Remove a file from the session branch via the file-tree operations boundary.
 *
 * @param {Object} session - Editable session object to modify.
 * @param {string} path - Workspace-relative file path to remove.
 * @param {string} [sha] - Expected blob SHA for conflict detection.
 * @returns {Promise<{ path: string, commitSha: string | null }>} Removed file path and resulting commit SHA.
 */
export function removeFileFromSession(session, path, sha) {
  return removeBranchFile(useGitStore().context, session, path, sha);
}

/**
 * Fetch the unified diff patch for a single file in a pull request session.
 *
 * @param {Object} session - Target session object containing PR `number`.
 * @param {string} path - Workspace-relative file path to inspect.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} Diff descriptor for the requested file.
 */
export function getFileDiff(session, path, signal) {
  return fileDiff(useGitStore().context, session, path, signal);
}

/**
 * Fetch a remote JSON Schema document by URL for form rendering or validation.
 *
 * @param {string} url - HTTP/HTTPS URL of the JSON Schema.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the fetch.
 * @returns {Promise<Object>} Parsed JSON Schema object; throws an Error on non-2xx responses.
 */
export async function fetchFileSchema(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Could not load the file schema.");
  return response.json();
}

/**
 * Create a new manual draft pull request session by name, optionally seeding
 * initial files on the session branch.
 *
 * @param {string} name - Human-readable session title.
 * @param {Object} [attempt] - Mutable retry tracker preserving branch/PR state across retries.
 * @param {(message: string) => void} [onProgress] - Progress message callback.
 * @param {Record<string, string>} [initialFiles] - Optional map of initial file paths to string contents.
 * @returns {Promise<Object>} Newly created and loaded session details object.
 */
export function createSessionByName(name, attempt, onProgress, initialFiles) {
  return createSession(
    useGitStore().context,
    name,
    attempt,
    onProgress,
    initialFiles,
  );
}

/**
 * Create an empty draft pull request session for AI chat or pre-generation
 * media uploads using customizable title, body, and branch slug options.
 *
 * @param {{ title: string, body?: string, branchTitle?: string, initialFiles?: Record<string, string> }} options - Draft PR creation parameters.
 * @param {Object} [attempt] - Mutable retry tracker preserving branch/PR state across retries.
 * @param {(message: string) => void} [onProgress] - Progress message callback.
 * @returns {Promise<Object>} Newly created and loaded session details object.
 */
export function createChatDraftSession(options, attempt, onProgress) {
  return createDraftSession(
    useGitStore().context,
    options,
    attempt,
    onProgress,
  );
}

/**
 * Upload one or more attached media files to the active session branch (or a
 * configured custom/bucket target) using the store's broker context.
 *
 * @param {File[]} files - Browser File objects to validate and upload.
 * @param {Object} session - Target session object supplying `branch` and `headSha`.
 * @param {Object} [options={}] - Optional overrides such as `config` or `commitMessage`.
 * @returns {Promise<{ target: string, commitSha: string | null, branch: string | null, files: Array<Object> }>} Upload summary and normalized file descriptors.
 */
export function uploadSessionMedia(files, session, options = {}) {
  return uploadMediaFiles(files, {
    ...options,
    context: useGitStore().context,
    session,
  });
}

export { generateSessionTitle };

/**
 * Run the legacy console-only chat test helper against the agentic backend.
 *
 * @param {string} prompt - User prompt string to test.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} Parsed backend test response.
 */
export function sendChatTest(prompt, signal) {
  return generateChatTest(prompt, signal);
}

/**
 * Run the legacy console-only preset test helper against the agentic backend.
 *
 * @param {string} prompt - User prompt string to test.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} Parsed backend preset response.
 */
export function sendPresetTest(prompt, signal) {
  return generatePresetTest(prompt, signal);
}

export { streamChat };

/**
 * Publish a prepared chat file bundle to a new or existing draft PR session
 * through the Git broker.
 *
 * @param {Object} bundle - Prepared chat draft bundle containing `draft` and `staged_files`.
 * @param {Object} [attempt] - Mutable retry tracker used to reconcile uncertain saves.
 * @param {Object | null} [session] - Existing PR session when updating an open session branch.
 * @returns {Promise<{ session: Object, commitSha: string, beforeSha: string | null, files: Array<Object>, documents: Array<Object> }>} Confirmed session metadata, commit SHA, and saved file documents.
 */
export function publishChatDraft(bundle, attempt, session) {
  return publishChatFiles(useGitStore().context, bundle, attempt, session);
}

/**
 * Combine the PR's text files with the active file and unsaved editor buffers.
 * Count each eligible path once, using the editor version before the Git version.
 *
 * @param {Object} session - Active PR session to read changed files from.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel in-flight reads.
 * @param {object} [editor] - Editor snapshot captured when the prompt was submitted.
 * @returns {Promise<object | null>} Draft context, or null when no eligible files exist.
 */
export async function readSessionDraft(session, signal, editor) {
  const context = useGitStore().context;
  const { files, incomplete } = await sessionFiles(context, session, signal);

  // Refuse chat context loading when the broker could not return the complete changed-file list.
  if (incomplete)
    throw new Error(
      "The changed-file list is incomplete. Refresh the session before using chat.",
    );

  const status = new Map(files.map((file) => [file.path, file.status]));
  const edits = editor?.edits ?? {};
  const paths = new Set([...status.keys(), ...Object.keys(edits)]);
  if (editor?.activePath) paths.add(editor.activePath);
  for (const path of paths) {
    if (status.get(path) === "removed" || !chatContextIncludes(path))
      paths.delete(path);
  }
  if (paths.size > 100)
    throw new Error("This session has too many files for one chat request.");

  const contents = Object.create(null);
  let size = 0;

  for (const path of paths) {
    const text = Object.hasOwn(edits, path)
      ? edits[path]
      : (await fileContent(context, session, path, signal)).text;
    if (text === null) continue;
    size += text.length;
    if (size > 200_000)
      throw new Error(
        "This session's files are too large for one chat request.",
      );
    contents[path] = chatContextContent(text, path);
  }

  if (!Object.keys(contents).length) return null;
  const activePath =
    editor?.activePath && Object.hasOwn(contents, editor.activePath)
      ? editor.activePath
      : null;
  return {
    title: session.title,
    files: contents,
    activePath,
    unsavedPaths: Object.keys(edits).filter((path) =>
      Object.hasOwn(contents, path),
    ),
    activeOutsidePR: Boolean(activePath && !status.has(activePath)),
  };
}
