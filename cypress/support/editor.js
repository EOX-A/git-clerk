import { mockConfig } from "./config.js";
import { mockEmptyTree } from "./sessions.js";
import { visitSession } from "./files.js";
import { editorWorkspace, schemas } from "../fixtures/git/editor.js";
import { readOnly } from "../fixtures/git/operations.js";

/**
 * Open an editor backed by file fixtures and, optionally, one expected save.
 * @param {object[]} files - File fixtures in tab order.
 * @param {object} [options] - Per-case editor controls.
 * @param {object} [options.edit] - Expected saved document.
 * @param {Promise<void>} [options.release] - Hold the publish response until resolved.
 * @param {boolean} [options.writable] - Repository push permission.
 * @returns {void} Opens the fixture session after registering every route.
 */
export function openEditor(files, { edit, release, writable = true } = {}) {
  const { details, changes, blobs, receipt, saved } = editorWorkspace(
    files,
    edit,
  );
  const pull = `/api/git/pulls/${details.number}`;
  let head = details.head_sha;
  cy.viewport(1600, 900);
  mockConfig({}, schemas);
  mockEmptyTree();
  if (!writable) {
    cy.intercept(
      { method: "GET", pathname: "/api/git/repo" },
      { body: readOnly },
    );
  }
  cy.intercept("GET", "/narrative-preview.html*", {
    fixture: "narrative-preview.html",
    headers: { "content-type": "text/html" },
  }).as("preview");
  cy.intercept("GET", pull, (req) => {
    req.reply({ body: { ...details, head_sha: head } });
  }).as("details");
  cy.intercept("GET", `${pull}/files`, { body: changes }).as("changes");
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
    const { path, ref } = req.query;
    expect(blobs, "requested file").to.have.own.property(path);
    expect(ref, "editor revision").to.equal(head);
    req.reply({ body: blobs[path] });
  }).as("editorFile");
  cy.intercept(
    {
      method: "GET",
      pathname: "/api/git/file",
      query: { ref: details.head_branch },
    },
    (req) => {
      expect(req.query.path, "save preflight").to.equal(edit?.path);
      req.reply({ body: blobs[req.query.path] });
    },
  ).as("preflight");
  cy.intercept("POST", "/api/git/publish", async (req) => {
    expect(edit, "expected save").to.exist;
    expect(req.body.target_branch).to.equal(details.head_branch);
    expect(req.body.files).to.deep.equal({ [edit.path]: edit.text });
    await release;
    head = receipt.commit_sha;
    blobs[saved.path] = saved;
    req.reply({ body: receipt });
  }).as("save");
  visitSession(details.number);
  cy.wait("@editorFile");
}
