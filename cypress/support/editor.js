import { mockConfig } from "./config.js";
import { mockEmptyTree } from "./sessions.js";
import { visitSession } from "./files.js";
import { editorWorkspace, schemas } from "../fixtures/git/editor.js";
import { readOnly } from "../fixtures/git/operations.js";
import { session } from "../fixtures/git/changes.js";

/**
 * Locate a control in the same-origin preview after its document loads.
 * @param {string} selector - Selector inside the preview.
 * @returns {Cypress.Chainable} The preview control.
 */
export function inside(selector) {
  return cy
    .get("#previewFrame")
    .its("0.contentDocument.body")
    .should("not.be.empty")
    .then(cy.wrap)
    .find(selector);
}

/**
 * Serve the same-origin preview before opening a saved file or generating a draft.
 * @returns {void} Registers the local iframe and its request alias.
 */
export function mockNarrativePreview() {
  cy.intercept("GET", "/narrative-preview.html*", {
    fixture: "narrative-preview.html",
    headers: { "content-type": "text/html" },
  }).as("preview");
}

/**
 * Open an editor backed by file fixtures and, optionally, one expected save.
 * @param {object[]} files - File fixtures in tab order.
 * @param {object} [options] - Per-case editor controls.
 * @param {object} [options.edit] - Expected saved document.
 * @param {Promise<void>} [options.release] - Hold the publish response until resolved.
 * @param {boolean} [options.writable] - Repository push permission.
 * @param {object[]} [options.schemaMap] - Inline or URL-based schemas for this workspace.
 * @returns {void} Opens the fixture session after registering every route.
 */
export function openEditor(
  files,
  { edit, release, writable = true, schemaMap = schemas } = {},
) {
  const { details, changes, blobs, receipt, saved } = editorWorkspace(
    files,
    edit,
  );
  const pull = `/api/git/pulls/${details.number}`;
  let head = details.head_sha;
  cy.viewport(1600, 900);
  mockConfig({}, schemaMap);
  mockEmptyTree();
  if (!writable) {
    cy.intercept(
      { method: "GET", pathname: "/api/git/repo" },
      { body: readOnly },
    );
  }
  mockNarrativePreview();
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

/**
 * Locate the source editor for a specific repository path.
 * @param {object} file - File fixture.
 * @returns {Cypress.Chainable} Source textarea.
 */
export function source(file) {
  return cy.get(`textarea[aria-label="Source for ${file.path}"]`);
}

/**
 * Confirm the editor is clean and the expected commit reached the PR.
 * @returns {void} Checks exactly one preflight, write and successful UI transition.
 */
export function expectSaved() {
  cy.wait(["@preflight", "@save", "@changes"]);
  cy.contains("button", "Saved")
    .should("be.disabled")
    .and("have.attr", "title", `Saved to session #${session.number}`);
  cy.get('[aria-label="Open files"] [aria-label="Unsaved changes"]').should(
    "not.exist",
  );
  cy.get("@preflight.all").should("have.length", 1);
  cy.get("@save.all").should("have.length", 1);
}

/**
 * Locate the name input inside the real EOX form component.
 * @returns {Cypress.Chainable} Catalogue name field.
 */
export function nameField() {
  return cy
    .get("#file-mode-content eox-jsonform")
    .shadow()
    .find('input[type="text"]:visible');
}
