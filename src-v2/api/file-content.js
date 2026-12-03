import { Base64 } from "js-base64";
import { previewMediaType } from "../helpers/media-preview.js";
import { brokerAuthor, publishGitBundle } from "./git-broker.js";

/**
 * Fetch a file from the session's head commit or branch through the Git broker
 * and decode base64 UTF-8 text up to 1 MiB, flagging binary or oversized files as unavailable.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Session metadata providing `headSha`, `branch`, `headOwner`, and `headRepo`.
 * @param {string} path - Repository-relative file path to read.
 * @param {AbortSignal} [signal] - Optional signal to abort the request.
 * @returns {Promise<Object & { text: string | null, unavailable: string, owner: string, repo: string }>} Broker file response augmented with decoded `text` or an `unavailable` reason.
 */
export async function fileContent(context, session, path, signal) {
  const data = await context.request("/file", {
    query: {
      path: path.replace(/^\//, ""),
      ref: session.headSha || session.branch,
    },
    signal,
  });

  const mediaType = previewMediaType(path);
  let text = null;
  let unavailable = "";

  // Non-SVG media, files over 1 MiB, and non-UTF-8/NUL-containing blobs cannot be edited as text.
  if (mediaType && mediaType !== "image/svg+xml") {
    unavailable = "This media file cannot be edited as text.";
  } else if (data.encoding !== "base64" || data.size > 1024 * 1024) {
    unavailable = "This file is too large to edit here.";
  } else {
    try {
      text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        Base64.toUint8Array(data.content),
      );
      if (text.includes("\0")) throw new Error("Binary file");
    } catch {
      text = null;
      unavailable = "This file is binary or is not UTF-8 text.";
    }
  }

  return {
    ...data,
    text,
    unavailable,
    owner: session.headOwner,
    repo: session.headRepo,
  };
}

/**
 * Commit a manual file edit to the session branch via `/publish`, verifying
 * the current branch blob SHA beforehand to prevent overwriting concurrent changes.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session containing `canEdit`, `branch`, `number`, `title`, and `body`.
 * @param {string} path - Repository-relative path of the file being saved.
 * @param {string} text - Updated UTF-8 file content to commit.
 * @param {string} sha - Expected Git blob SHA loaded when the file was opened or last saved.
 * @returns {Promise<{ sha: string, commitSha: string }>} New file blob SHA and head commit SHA; throws status 409 on SHA conflict.
 */
export async function saveFileContent(context, session, path, text, sha) {
  if (!session.canEdit) throw new Error("This session is read-only.");

  // Publish does not take an expected blob SHA, so compare it with the current branch first.
  const latest = await context
    .request("/file", { query: { path, ref: session.branch } })
    .catch((error) => {
      if (error.status !== 404) throw error;
      return null;
    });

  if (!sha || latest?.sha !== sha)
    throw Object.assign(new Error("The file changed since it was opened."), {
      status: 409,
    });

  const result = await publishGitBundle(
    context,
    {
      files: { [path]: text },
      commit_message: `chore: update ${path}`,
      target_branch: session.branch,
      pr_title: session.title,
      pr_body: session.body,
    },
    session,
  );

  // Confirm that the broker response includes the updated blob SHA and matches the target PR and branch.
  const file = result.files_committed?.find((entry) => entry.path === path);
  if (
    !file?.sha ||
    !result.commit_sha ||
    result.branch !== session.branch ||
    result.pr_number !== session.number
  )
    throw new Error(
      "The Git broker did not confirm the file save. Refresh the session to check its current state.",
    );

  return { sha: file.sha, commitSha: result.commit_sha };
}

/**
 * Fetch the unified diff and base/head patch metadata for a single file in a PR session.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - PR session containing `number`.
 * @param {string} path - Repository-relative file path to diff.
 * @param {AbortSignal} [signal] - Optional signal to abort the diff request.
 * @returns {Promise<Object>} Broker diff response for the requested file path.
 */
export function fileDiff(context, session, path, signal) {
  return context.request(`/pulls/${session.number}/diff`, {
    query: { path },
    signal,
  });
}

/**
 * Delete a file at a specific blob SHA from the session branch through the Git broker.
 *
 * @param {Object} context - Initialized Git broker client context.
 * @param {Object} session - Editable PR session containing `canEdit` and `branch`.
 * @param {string} path - Repository-relative file path to delete.
 * @param {string} sha - Current Git blob SHA of the file to delete.
 * @returns {Promise<Object>} Broker deletion confirmation payload containing `status`, `path`, `branch`, and `commit_sha`.
 */
export function deleteFileContent(context, session, path, sha) {
  if (!session.canEdit) throw new Error("This session is read-only.");
  if (!sha) throw new Error("Reload this file before deleting it.");

  return context.request("/file", {
    method: "DELETE",
    branch: session.branch,
    body: {
      branch: session.branch,
      path,
      sha,
      commit_message: `chore: delete ${path}`,
      author: brokerAuthor(context),
    },
  });
}
