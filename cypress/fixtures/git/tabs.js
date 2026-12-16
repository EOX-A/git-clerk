import sessions from "./sessions.json";
import added from "./added-file.json";

export const notes = "notes.md";
export const project = "projects/catalog.json";
export const summary = "reports/summary.md";
export const product = "products/catalog.json";
export const paths = [notes, project, summary, product];
export const manyPaths = Array.from(
  { length: 32 },
  (_, i) => `reports/section-${i + 1}.md`,
);
export const session = sessions.pull_requests.find((pr) => pr.number === 45);
export const other = sessions.pull_requests.find((pr) => pr.number === 42);
export const schemaMap = [
  {
    path: "/<folder>/catalog.json",
    schema: { type: "object", properties: { name: { type: "string" } } },
  },
];

export const contents = {
  [project]: '{"name":"Project catalogue"}',
  [product]: '{"name":"Product catalogue"}',
};

/**
 * Build a PR, changed paths and matching blobs for one tab workspace.
 * @param {object} pr - Session summary from the shared sidebar.
 * @param {string[]} orderedPaths - Paths in the broker's response order.
 * @returns {object} Detail, changes and base64 file fixtures keyed by full path.
 */
export function tabWorkspace(pr, orderedPaths) {
  const files = orderedPaths.map((filename) => ({
    ...added,
    filename,
    additions: 1,
  }));
  const blobs = orderedPaths.map((path) => {
    const text = contents[path] ?? `Session ${pr.number} - ${path}`;
    return [
      path,
      {
        path,
        encoding: "base64",
        content: btoa(text),
        size: text.length,
        sha: `blob-${pr.number}-${path}`,
      },
    ];
  });
  return {
    details: { ...pr, changed_files: files.length },
    changes: { files },
    blobs: Object.fromEntries(blobs),
  };
}
