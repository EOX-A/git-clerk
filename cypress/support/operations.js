import { session, contents } from "../fixtures/git/changes.js";
import {
  initial,
  original,
  copy,
  publishedFile,
  deletion,
  deleted,
  renamed,
  missing,
} from "../fixtures/git/operations.js";
import unavailable from "../fixtures/git/unavailable.json";

/**
 * Serve the branch at its current revision and advance it only on expected writes.
 * Branch reads are separate from editor reads so a cached blob cannot satisfy
 * a name or SHA check.
 * @param {object} [options] - Per-test branch behavior.
 * @param {object} [options.destination] - Expected publish target, if any.
 * @param {Promise<void>} [options.release] - Hold the publish response until resolved.
 * @param {object} [options.remote] - Live blob that differs from the displayed tree.
 * @param {boolean} [options.mismatch] - Return a different copy after publishing.
 * @param {boolean} [options.failDelete] - Reject deletion after verifying the copy.
 * @returns {void} Registers the file operation routes before opening the workspace.
 */
export function mockOperations({
  destination,
  release,
  remote,
  mismatch,
  failDelete,
} = {}) {
  const pull = `/api/git/pulls/${session.number}`;
  const branch = session.head_branch;
  const reads = [];
  let current = initial;
  cy.viewport(1600, 900);
  cy.intercept("GET", pull, (req) => req.reply({ body: current.details })).as(
    "details",
  );
  cy.intercept("GET", `${pull}/files`, (req) =>
    req.reply({ body: current.changes }),
  ).as("changes");
  cy.intercept({ method: "GET", pathname: "/api/git/tree" }, (req) => {
    expect(req.query.ref).to.equal(current.details.head_sha);
    const directory = current.tree[req.query.path];
    expect(directory, "known directory").to.exist;
    req.reply({ body: directory });
  }).as("directory");
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
    const { path, ref } = req.query;
    expect(ref, "editor revision").to.equal(current.details.head_sha);
    const blob = current.blobs[path];
    expect(blob, `committed file ${path}`).to.exist;
    req.reply({ body: blob });
  }).as("editorFile");
  cy.intercept(
    { method: "GET", pathname: "/api/git/file", query: { ref: branch } },
    (req) => {
      const { path } = req.query;
      reads.push(path);
      const blob = remote?.path === path ? remote : current.blobs[path];
      req.reply(blob ? { body: blob } : { statusCode: 404, body: missing });
    },
  ).as("branchFile");

  cy.intercept("POST", "/api/git/publish", async (req) => {
    expect(destination, "expected publication").to.exist;
    const isCopy = destination.path === copy.path;
    expect(reads, "preflight checks").to.deep.equal(
      isCopy ? [original.path, copy.path] : [destination.path],
    );
    expect(req.body.target_branch).to.equal(branch);
    expect(req.body.files).to.deep.equal({
      [destination.path]: isCopy ? contents[original.path] : "",
    });
    const { workspace, receipt } = publishedFile(destination, mismatch);
    await release;
    current = workspace;
    req.reply({ body: receipt });
  }).as("publish");

  cy.intercept("DELETE", "/api/git/file", (req) => {
    // Both fresh reads must have completed after the copy, before removal.
    expect(reads, "checks before deleting").to.deep.equal(
      destination
        ? [original.path, copy.path, original.path, copy.path]
        : [original.path],
    );
    expect(req.body).to.include({
      branch,
      path: original.path,
      sha: original.sha,
    });
    if (failDelete) {
      req.reply({ statusCode: 503, body: unavailable });
      return;
    }
    current = destination ? renamed : deleted;
    req.reply({ body: deletion });
  }).as("remove");
}
