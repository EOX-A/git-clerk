import sessions from "./sessions.json";

export const added = {
  filename: "reports/coast.md",
  status: "added",
  additions: 2,
  deletions: 0,
};
export const modified = {
  filename: "survey.md",
  status: "modified",
  additions: 3,
  deletions: 1,
};
export const renamed = {
  filename: "data/stations.csv",
  previous_filename: "data/sites.csv",
  status: "renamed",
  additions: 0,
  deletions: 0,
};
export const removed = {
  filename: "archive/tides.txt",
  status: "removed",
  additions: 0,
  deletions: 2,
};
export const files = [added, modified, renamed, removed];
export const session = {
  ...sessions.pull_requests.find((pr) => pr.number === 45),
  base_sha: "base-45",
  changed_files: files.length,
};

export const contents = {
  [added.filename]: "# Coast\nLow tide",
  [modified.filename]: "Survey\nStation A\nStation B",
  [renamed.filename]: "station,depth\nA,20",
  [removed.filename]: "Tide log\nHigh tide",
};
export const diff = {
  patch: "@@ -0,0 +1,2 @@\n+# Coast\n+Low tide",
};
export const savedText = contents[added.filename] + "\nHigh tide";
export const savedChange = { ...added, additions: 3 };
export const commit = {
  pr_number: session.number,
  branch: session.head_branch,
  commit_sha: "revision-45-saved",
  files_committed: [{ path: added.filename, sha: "coast-saved" }],
};

/**
 * Encode the ASCII fixture text in the Git broker's file response format.
 * @param {string} path - Path to read from the fixture.
 * @param {boolean} [saved] - Whether the edit to the coast report was committed.
 * @returns {object} File contents and blob metadata for the requested revision.
 */
export function fileResponse(path, saved = false) {
  const updated = saved && path === added.filename;
  const text = updated ? savedText : contents[path];
  return {
    path,
    content: btoa(text),
    encoding: "base64",
    size: text.length,
    sha: updated ? commit.files_committed[0].sha : `blob-${path}`,
  };
}
