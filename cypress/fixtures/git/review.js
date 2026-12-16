import sessions from "./sessions.json";
import addedFile from "./added-file.json";
import emptyFile from "./empty-file.json";

// Keep the PR identities in sync with the shared sidebar page.
const byNumber = (number) =>
  sessions.pull_requests.find((pr) => pr.number === number);
export const draft = {
  ...byNumber(45),
  changed_files: 1,
  body: "Original survey description",
};
export const collaboratorDraft = {
  ...byNumber(41),
  changed_files: 1,
  ci_status: "success",
};
export const closed = { ...byNumber(43), changed_files: 1 };
export const published = { ...byNumber(44), changed_files: 1 };

export const file = { ...emptyFile, path: "notes.md" };
export const changes = { files: [{ ...addedFile, filename: file.path }] };
export const savedFile = {
  ...file,
  content: "U3VydmV5",
  size: 6,
  sha: "survey-blob",
};
export const savedCommit = {
  branch: collaboratorDraft.head_branch,
  pr_number: collaboratorDraft.number,
  commit_sha: "revision-41-saved",
  files_committed: [{ path: savedFile.path, sha: savedFile.sha }],
};
