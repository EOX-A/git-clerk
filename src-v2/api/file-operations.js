import { fileContent, deleteFileContent } from "./file-content.js";
import { publishGitBundle } from "./git-broker.js";

/**
 * Create an HTTP 409 Conflict Error for stale blob SHAs or existing path collisions.
 *
 * @param {string} message - Human-readable conflict description.
 * @returns {Error & { status: 409 }} Error instance with `status: 409`.
 */
const conflict = (message) =>
  Object.assign(new Error(message), { status: 409 });

/**
 * Validate that a repository-relative path contains no URL-reserved characters,
 * control characters, backslashes, or relative traversal segments (`.` / `..`).
 *
 * @param {string} path - Repository-relative file path to validate.
 * @returns {void} Throws an Error when the path is unsafe for broker addressing.
 */
function checkPath(path) {
  // The broker builds provider URLs from paths. Don't allow URL or path escapes.
  if (
    /[\\%?#\x00-\x1f\x7f]/.test(path) ||
    path.split("/").some((part) => !part || part === "." || part === "..")
  )
    throw new Error(
      "This file path contains characters the Git broker cannot safely address.",
    );
}

/**
 * Join an optional parent folder and a single-segment filename into a validated
 * repository-relative file path for tree creation or rename operations.
 *
 * @param {string} folder - Parent directory path (empty string for the repository root).
 * @param {string} name - Single file name without `/` separators.
 * @returns {string} Validated repository-relative file path.
 */
export function branchFilePath(folder, name) {
  const filename = name.trim();
  if (!filename || filename.includes("/"))
    throw new Error("Enter a file name without a folder path.");

  const path = folder ? `${folder}/${filename}` : filename;
  checkPath(path);
  return path;
}

/**
 * Ensure the session is editable and targets a dedicated session branch rather
 * than the PR base branch or the repository's default branch.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - PR session to verify for write access.
 * @returns {void} Throws an Error if the session or branch is read-only.
 */
function checkBranch(context, session) {
  if (
    !session.canEdit ||
    !session.branch ||
    session.branch === session.baseBranch ||
    session.branch === context.repository.default_branch
  )
    throw new Error("This session is read-only.");
}

/**
 * Read a file directly from the latest tip of the session branch (ignoring any
 * cached `session.headSha`) so tree mutations always inspect the live branch state.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Active PR session.
 * @param {string} path - Repository-relative file path to read.
 * @returns {Promise<Object>} Live file details and decoded text from the branch head.
 */
function currentFile(context, session, path) {
  return fileContent(context, { ...session, headSha: null }, path);
}

/**
 * Verify that no file currently exists at `path` on the session branch, throwing
 * a 409 conflict error if the path is already occupied.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Active PR session.
 * @param {string} path - Candidate repository-relative destination path.
 * @returns {Promise<void>} Resolves when the path returns 404; throws on existing file or request failure.
 */
async function checkAvailable(context, session, path) {
  try {
    await currentFile(context, session, path);
  } catch (error) {
    if (error.status === 404) return;
    throw error;
  }

  throw conflict("A file or folder already has that name.");
}

/**
 * Create a new file on the session branch after confirming the path is unused
 * and verifying the broker's committed file receipt.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session.
 * @param {string} path - Repository-relative path for the new file.
 * @param {string} text - Initial UTF-8 content to write.
 * @param {string} message - Git commit message for the creation commit.
 * @returns {Promise<string>} Confirmed head commit SHA after creating the file.
 */
async function writeNewFile(context, session, path, text, message) {
  await checkAvailable(context, session, path);

  const result = await publishGitBundle(
    context,
    {
      files: { [path]: text },
      commit_message: message,
      target_branch: session.branch,
      pr_title: session.title,
      pr_body: session.body,
    },
    session,
  );

  // Require a confirmed blob SHA and matching PR/branch in the broker receipt.
  const file = result.files_committed?.find((entry) => entry.path === path);
  if (
    !file?.sha ||
    !result.commit_sha ||
    result.pr_number !== session.number ||
    result.branch !== session.branch
  )
    throw Object.assign(
      new Error(
        "The broker did not confirm the new file on this session. Check the file list before retrying.",
      ),
      { refresh: true },
    );

  return result.commit_sha;
}

/**
 * Read an existing file from the live session branch and verify its blob SHA
 * against `expectedSha` when provided, throwing a 409 conflict if stale.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Active PR session.
 * @param {string} path - Repository-relative file path to read.
 * @param {string} [expectedSha] - Expected Git blob SHA to compare against the live branch.
 * @returns {Promise<Object>} Verified file content and metadata from the branch head.
 */
async function readOriginal(context, session, path, expectedSha) {
  const current = await currentFile(context, session, path);
  if (!current.sha || (expectedSha && current.sha !== expectedSha))
    throw conflict(
      "This file changed in the repository. Refresh the file tree and try again.",
    );

  return current;
}

/**
 * Delete an existing file by its verified blob SHA and confirm the broker's
 * deletion receipt for the session branch.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session.
 * @param {string} path - Repository-relative file path to remove.
 * @param {string} sha - Verified Git blob SHA of the file being removed.
 * @returns {Promise<string>} Confirmed head commit SHA from the deletion commit.
 */
async function removeOriginal(context, session, path, sha) {
  const result = await deleteFileContent(context, session, path, sha);
  if (
    result.status !== "deleted" ||
    result.path !== path ||
    result.branch !== session.branch ||
    !result.commit_sha
  )
    throw Object.assign(
      new Error(
        "The broker did not confirm the deletion. Check the file list before retrying.",
      ),
      { refresh: true },
    );

  return result.commit_sha;
}

/**
 * Create an empty text file at `path` on an editable session branch after
 * checking branch permissions, path safety, and name availability.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session.
 * @param {string} path - Repository-relative path for the new file.
 * @returns {Promise<{ commitSha: string }>} Object containing the new head `commitSha`.
 */
export async function createBranchFile(context, session, path) {
  checkBranch(context, session);
  checkPath(path);

  const commitSha = await writeNewFile(
    context,
    session,
    path,
    "",
    `chore: add ${path}`,
  );
  return { commitSha };
}

/**
 * Rename a text file (up to 1 MiB) on the session branch using a verified
 * two-commit copy-then-delete sequence, leaving the copy intact for recovery if deletion fails.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session.
 * @param {string} path - Current repository-relative path of the file.
 * @param {string} destination - Target repository-relative path for the renamed file.
 * @param {string} [expectedSha] - Expected Git blob SHA of the source file before renaming.
 * @returns {Promise<{ commitSha: string, copyCommitSha: string } | undefined>} Final deletion `commitSha` and intermediate `copyCommitSha`, or `undefined` when paths are identical.
 */
export async function renameBranchFile(
  context,
  session,
  path,
  destination,
  expectedSha,
) {
  checkBranch(context, session);
  checkPath(path);
  checkPath(destination);
  if (path === destination) return;

  const source = await readOriginal(context, session, path, expectedSha);
  if (source.text === null)
    throw new Error(
      "Only text files up to 1 MiB can be renamed with this Git broker.",
    );

  const copyCommitSha = await writeNewFile(
    context,
    session,
    destination,
    source.text,
    `chore: copy ${path} to ${destination}`,
  );

  // Rename is two commits with today's broker. Recheck before removing the old path.
  try {
    const original = await readOriginal(context, session, path, source.sha);
    const copy = await currentFile(context, session, destination);

    // Ensure the newly written copy has the exact same blob SHA as the source before deleting the original.
    if (copy.sha !== original.sha)
      throw conflict("The new copy no longer matches the original.");

    const commitSha = await removeOriginal(
      context,
      session,
      path,
      original.sha,
    );
    return { commitSha, copyCommitSha };
  } catch (cause) {
    throw Object.assign(
      new Error(
        "The new file was saved, but removal of the original was not confirmed. Check both names in Files before retrying.",
        { cause },
      ),
      { refresh: true },
    );
  }
}

/**
 * Delete a file from an editable session branch after verifying that its live
 * branch blob SHA still matches `expectedSha`.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session.
 * @param {string} path - Repository-relative file path to delete.
 * @param {string} [expectedSha] - Expected Git blob SHA of the file to delete.
 * @returns {Promise<{ commitSha: string }>} Object containing the deletion commit's `commitSha`.
 */
export async function removeBranchFile(context, session, path, expectedSha) {
  checkBranch(context, session);
  checkPath(path);

  const { sha } = await readOriginal(context, session, path, expectedSha);
  const commitSha = await removeOriginal(context, session, path, sha);
  return { commitSha };
}
