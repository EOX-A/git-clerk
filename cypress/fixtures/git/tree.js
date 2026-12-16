import { added, modified, renamed } from "./changes.js";

// Deliberately mix provider folder types and return entries out of display order.
export const root = {
  entries: [
    { type: "file", name: modified.filename, path: modified.filename },
    { type: "dir", name: "reports", path: "reports" },
    { type: "file", name: "README.md", path: "README.md" },
    { type: "tree", name: "data", path: "data" },
  ],
};

export const reports = {
  entries: [
    { type: "file", name: "coast.md", path: added.filename },
    { type: "dir", name: "annual", path: "reports/annual" },
  ],
};
export const annual = {
  entries: [
    { type: "file", name: "summary.md", path: "reports/annual/summary.md" },
  ],
};
export const data = {
  entries: [{ type: "file", name: "stations.csv", path: renamed.filename }],
};
export const olderReports = {
  entries: [{ type: "file", name: "obsolete.md", path: "reports/obsolete.md" }],
};

export const readmeText = "# Survey guide";
export const readme = {
  path: "README.md",
  content: btoa(readmeText),
  encoding: "base64",
  size: readmeText.length,
  sha: "blob-readme",
};
