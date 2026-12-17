import draft from "./draft.json";
import { session } from "../git/changes.js";
import added from "../git/added-file.json";
import { editorBlob } from "../git/editor.js";

export const author = {
  name: "Alice",
  email: "alice@example.test",
  username: "alice",
};
export const missing = { statusCode: 404, body: { detail: "File not found" } };
export const unavailable = {
  statusCode: 503,
  body: { detail: "Confirmation lost" },
};
export const rejected = { statusCode: 422, body: { detail: "Write rejected" } };
export const simulated = { body: { mode: "sandbox_dry_run" } };

/** Build a complete chat turn for the supplied paths. */
export function reply(files, title = draft.draft.title) {
  return { ...draft, draft: { title, files } };
}

export const nestedPath = "reports/Ålesund coast/high tide.md";
export const collections = Object.fromEntries(
  Array.from({ length: 6 }, (_, i) => [
    `products/site-${i}/collection.json`,
    { id: `site-${i}`, description: `Original station ${i}` },
  ]),
);
export const changedPath = Object.keys(collections)[2];
export const changed = {
  [changedPath]: {
    ...collections[changedPath],
    description: "Updated northern station",
  },
};
export const manyLines = Array.from(
  { length: 420 },
  (_, i) => `Reading ${i + 1}\n`,
).join("");

/** Keep immutable before/after file snapshots so message diffs can read older commits. */
export function branchFixture(pr = session, initial = {}) {
  const revisions = new Map([[pr.head_sha, initial]]);
  const head = { ...pr, changed_files: Object.keys(initial).length };
  const current = () => revisions.get(head.head_sha);
  return {
    head,
    changes: () => ({
      files: Object.keys(current()).map((filename) => ({ ...added, filename })),
    }),
    read(path, ref) {
      const revision = ref === head.head_branch ? head.head_sha : ref;
      const files = revisions.get(revision);
      if (!files) throw new Error(`Unexpected revision ${revision}`);
      if (!Object.hasOwn(files, path)) return missing;
      const text = files[path];
      return { body: editorBlob({ path, text }, `${revision}-${path}`) };
    },
    commit(files) {
      const previous = head.head_sha;
      const next = { ...current(), ...files };
      head.head_sha = `commit-${head.number}-${revisions.size}`;
      head.changed_files = Object.keys(next).length;
      revisions.set(head.head_sha, next);
      return {
        commit_sha: head.head_sha,
        base_commit_sha: previous,
        pr_number: head.number,
        branch: head.head_branch,
        files_committed: Object.keys(files).map((path) => ({
          path,
          sha: `${head.head_sha}-${path}`,
        })),
      };
    },
  };
}
