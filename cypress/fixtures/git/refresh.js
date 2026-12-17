import { draft, file } from "./review.js";
import sessions from "./sessions.json";
import addedFile from "./added-file.json";
import unavailable from "./unavailable.json";

// The sidebar summary predates the title and file changes returned by the detail endpoint.
export const current = {
  ...draft,
  title: "Coastal survey notes",
  changed_files: 2,
};
export const inReview = { ...current, draft: false, ci_status: "pending" };
export const relocated = {
  ...current,
  head_branch: "session/bob/coastal-survey",
};
export const other = sessions.pull_requests.find((pr) => pr.number === 42);

export const files = [file, { ...file, path: "report.md" }];
export const changes = {
  files: files.map(({ path }) => ({ ...addedFile, filename: path })),
};

export const failures = {
  401: { detail: "Authentication expired" },
  403: { detail: "Access denied" },
  404: { detail: "Not found" },
  429: { detail: "Rate limit exceeded" },
  503: unavailable,
};
