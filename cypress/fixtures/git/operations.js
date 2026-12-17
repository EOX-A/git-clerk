import { added, modified, fileResponse, session } from "./changes.js";
import empty from "./empty-file.json";
import addition from "./added-file.json";
import repository from "./repository.json";

export const readOnly = { ...repository, permissions: { push: false } };
export const missing = { detail: "File not found" };
export const original = fileResponse(modified.filename);
export const copy = { ...original, path: "observations.md" };
export const rootFile = { ...empty, path: "notes.md" };
export const nestedFile = { ...empty, path: "reports/Café notes.md" };
export const occupied = { ...original, path: "remote.md" };
export const changed = {
  ...original,
  sha: "other-blob",
  content: btoa("Updated"),
  size: 7,
};
const coast = fileResponse(added.filename);

/**
 * Build consistent PR, directory and blob responses for one branch revision.
 * @param {string} head - Commit SHA.
 * @param {object[]} files - Blobs on the branch.
 * @param {object[]} changes - PR entries relative to the base.
 * @returns {object} Responses for the workspace at this commit.
 */
function revision(head, files, changes) {
  const tree = {
    "": { entries: [{ type: "dir", name: "reports", path: "reports" }] },
    reports: { entries: [] },
  };
  const blobs = {};
  for (const file of files) {
    const { path, sha } = file;
    const parts = path.split("/");
    const name = parts.pop();
    tree[parts.join("/")].entries.push({ type: "file", name, path, sha });
    blobs[path] = file;
  }
  return {
    details: { ...session, head_sha: head, changed_files: changes.length },
    changes: { files: changes },
    tree,
    blobs,
  };
}

export const initial = revision(
  session.head_sha,
  [original, coast],
  [modified, added],
);

/**
 * Model the add commit, including a possible concurrent edit before verification.
 * @param {object} file - New or copied blob.
 * @param {boolean} [mismatch] - Replace the copy before the client verifies its SHA.
 * @returns {object} Publish receipt and subsequent branch reads.
 */
export function publishedFile(file, mismatch = false) {
  const head = "revision-published";
  const blob = mismatch ? { ...changed, path: file.path } : file;
  return {
    receipt: {
      pr_number: session.number,
      branch: session.head_branch,
      commit_sha: head,
      files_committed: [{ path: file.path, sha: file.sha }],
    },
    workspace: revision(
      head,
      [original, coast, blob],
      [
        modified,
        added,
        {
          ...addition,
          filename: file.path,
          additions: blob.size ? atob(blob.content).split("\n").length : 0,
        },
      ],
    ),
  };
}

export const deletion = {
  status: "deleted",
  path: original.path,
  branch: session.head_branch,
  commit_sha: "revision-removed",
};
export const deleted = revision(
  deletion.commit_sha,
  [coast],
  [
    { filename: original.path, status: "removed", additions: 0, deletions: 1 },
    added,
  ],
);
export const renamed = revision(
  deletion.commit_sha,
  [copy, coast],
  [
    {
      ...modified,
      filename: copy.path,
      previous_filename: original.path,
      status: "renamed",
    },
    added,
  ],
);
