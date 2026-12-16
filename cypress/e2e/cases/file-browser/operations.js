import { mockOperations } from "../../../support/operations.js";
import { openTree, row } from "../../../support/tree.js";
import { added, contents } from "../../../fixtures/git/changes.js";
import {
  original,
  rootFile,
  nestedFile,
  copy,
  occupied,
  changed,
  readOnly,
} from "../../../fixtures/git/operations.js";

const create = 'button[aria-label="New file in repository root"]';
const name = '#drawer-files input[aria-label="New file name"]';
const rename = '#drawer-files input[aria-label="Rename file"]';
const error = '#drawer-files [role="alert"]';
const dialog = 'dialog[role="alertdialog"]';
const tabs = '[aria-label="Open files"] [role="tab"]';
const source = `textarea[aria-label="Source for ${original.path}"]`;
const duplicate = "A file or folder already has that name.";
const unsaved = "Save or discard this file's edits before continuing.";
const stale = "This file changed in the repository.";

/**
 * Open the original document and its tree with an isolated branch fixture.
 * @param {object} [options] - Operation responses for this test.
 * @returns {void} Waits for the editor and directory to be ready.
 */
function start(options) {
  mockOperations(options);
  openTree();
  cy.wait("@directory");
  cy.get(source).should("have.value", contents[original.path]);
}

/**
 * Verify the number of mutations, including on cancel and error paths.
 * @param {number} [publishes] - Expected create or copy requests.
 * @param {number} [deletes] - Expected removal requests.
 * @returns {void} Checks both write routes.
 */
function expectWrites(publishes = 0, deletes = 0) {
  cy.get("@publish.all").should("have.length", publishes);
  cy.get("@remove.all").should("have.length", deletes);
}

/**
 * Check the selected tab, committed text and visible file row together.
 * @param {object} file - Expected blob.
 * @returns {void} Verifies the editor read the new revision.
 */
function expectActive(file) {
  cy.get("@editorFile.all").should((requests) => {
    expect(requests.map(({ request }) => request.query.path)).to.include(
      file.path,
    );
  });
  cy.get(`${tabs}[aria-selected="true"]`).should(
    "have.attr",
    "title",
    file.path,
  );
  cy.get(`textarea[aria-label="Source for ${file.path}"]`).should(
    "have.value",
    atob(file.content),
  );
  row(file.path).should("have.attr", "aria-current", "true");
}

/**
 * Verify a committed change after switching from Files to Changes.
 * @param {string} path - Changed file path.
 * @param {string} label - Expected change status.
 * @returns {void} Checks the refreshed PR entry.
 */
function expectChange(path, label) {
  cy.get('[role="tab"][aria-controls="drawer-changes"]').click();
  cy.get(`#drawer-changes button[aria-label^="${path}, ${label}"]`).should(
    "be.visible",
  );
}

/**
 * Submit the last segment of a root or nested path in the inline form.
 * @param {object} file - Expected new file.
 * @returns {void} Verifies the file was published empty and opened in the tree.
 */
function submitCreation(file) {
  cy.get(name).should("have.focus");
  cy.get(name).type(`${file.path.split("/").pop()}{enter}`);
  cy.wait(["@publish", "@changes"]);
  cy.get(name).should("not.exist");
  expectActive(file);
  expectChange(file.path, "Added");
  expectWrites(1);
}

/**
 * Create a new empty file using the root toolbar button.
 * @returns {void} Checks the new active document and PR change.
 */
export function createRootFile() {
  start({ destination: rootFile });
  cy.get(create).click();
  submitCreation(rootFile);
}

/**
 * Create in a collapsed folder using a name with spaces and Unicode.
 * @returns {void} Checks auto-expansion and the exact nested branch path.
 */
export function createNestedFile() {
  start({ destination: nestedFile });
  row("reports").rightclick();
  cy.contains('[role="menuitem"]', "New file").click();
  row("reports").should("have.attr", "aria-expanded", "true");
  submitCreation(nestedFile);
}

/**
 * Cancel a root creation and an inline rename with Escape.
 * @returns {void} Checks that the original document and tree remain intact.
 */
export function cancelInlineEdit() {
  start();
  cy.get(create).click();
  cy.get(name).type("new.md{esc}");
  cy.get(name).should("not.exist");
  cy.get(create).should("have.focus");
  row(original.path).rightclick();
  cy.contains('[role="menuitem"]', "Rename").click();
  cy.get(rename).type("new{esc}");
  cy.get(rename).should("not.exist");
  expectActive(original);
  cy.get("@branchFile.all").should("have.length", 0);
  expectWrites();
}

/**
 * Collapse an expanded folder while naming a file inside it.
 * @returns {void} Confirms reopening the parent does not restore the pending form.
 */
export function cancelByCollapse() {
  start();
  row("reports").rightclick();
  cy.contains('[role="menuitem"]', "New file").click();
  cy.get(name).type("unfinished.md");
  row("reports").click();
  row("reports").should("have.attr", "aria-expanded", "false");
  row("reports").click();
  row(added.filename).should("be.visible");
  cy.get(name).should("not.exist");
  row("reports/unfinished.md").should("not.exist");
  expectWrites();
}

/**
 * Reject empty names, folder paths, reserved characters and sibling collisions.
 * @returns {void} Verifies validation happens locally before any branch lookup.
 */
export function rejectLocalNames() {
  start();
  cy.get(create).click();
  for (const [value, message] of [
    ["   ", "Enter a file name without a folder path."],
    ["..", "cannot safely address"],
    ["reports/new.md", "Enter a file name without a folder path."],
    ["report#1.md", "cannot safely address"],
    [" reports ", duplicate],
    [original.path, duplicate],
  ]) {
    cy.get(name).clear();
    cy.get(name).type(`${value}{enter}`);
    cy.get(name).should("have.attr", "aria-invalid", "true");
    cy.get(error).should("contain.text", message);
  }
  cy.get("@branchFile.all").should("have.length", 0);
  expectWrites();
}

/**
 * Try a name missing from the displayed tree but occupied on the live branch.
 * @returns {void} Checks that the conflict leaves the form editable.
 */
export function rejectRemoteName() {
  start({ remote: occupied });
  cy.get(create).click();
  cy.get(name).type(`${occupied.path}{enter}`);
  cy.wait("@branchFile")
    .its("request.query.path")
    .should("equal", occupied.path);
  cy.get(error).should("contain.text", duplicate);
  cy.get(name)
    .should("have.value", occupied.path)
    .and("not.have.attr", "readonly");
  expectWrites();
}

/**
 * Rename the active survey through the file menu and submit with Enter.
 * @returns {void} Checks the prefilled file name before replacing it.
 */
function submitRename() {
  row(original.path).rightclick();
  cy.contains('[role="menuitem"]', "Rename").click();
  cy.get(rename).should("have.value", original.path).and("have.focus");
  cy.get(rename).clear();
  cy.get(rename).type(`${copy.path}{enter}`);
}

/**
 * Exercise the verified copy and removal commits of a successful rename.
 * @returns {void} Checks the final revision, tab replacement and renamed change.
 */
export function renameTextFile() {
  start({ destination: copy });
  submitRename();
  cy.wait(["@publish", "@remove", "@changes"]);
  expectActive(copy);
  row(original.path).should("not.exist");
  cy.get(`${tabs}[title="${original.path}"]`).should("not.exist");
  expectChange(copy.path, "Renamed");
  cy.get(
    `#drawer-changes button[title="${original.path} → ${copy.path}"]`,
  ).should("be.visible");
  expectWrites(1, 1);
}

/**
 * Inspect a partial rename, then exit the form to reveal both paths.
 * @returns {void} Checks recovery guidance and the preserved original tab.
 */
function expectRecovery() {
  cy.wait(["@publish", "@changes"]);
  cy.get(error).should(
    "contain.text",
    "Check both names in Files before retrying.",
  );
  cy.get(rename).type("{esc}");
  expectActive(original);
  row(copy.path).should("be.visible");
  cy.get("@branchFile.all").should("have.length", 4);
}

/**
 * Simulate a concurrent change to the newly copied file.
 * @returns {void} Verifies no removal follows the failed blob comparison.
 */
export function preserveUnverifiedOriginal() {
  start({ destination: copy, mismatch: true });
  submitRename();
  expectRecovery();
  expectWrites(1);
}

/**
 * Reject the deletion commit after a verified copy.
 * @returns {void} Checks both files can be opened for recovery without a retry.
 */
export function recoverFailedRemoval() {
  start({ destination: copy, failDelete: true });
  submitRename();
  expectRecovery();
  row(copy.path).click();
  expectActive(copy);
  expectWrites(1, 1);
}

/**
 * Open the confirmation prompt for the source file.
 * @returns {void} Verifies the prompt identifies the selected path.
 */
function promptDelete() {
  row(original.path).rightclick();
  cy.contains('[role="menuitem"]', "Delete").click();
  cy.get(`${dialog} strong`).should("have.text", original.path);
}

/**
 * Cancel a deletion before the branch is read.
 * @returns {void} Checks that the selected file survives unchanged.
 */
export function cancelDeletion() {
  start();
  promptDelete();
  cy.contains(`${dialog} button`, "Cancel").click();
  cy.get(dialog).should("not.exist");
  expectActive(original);
  cy.get("@branchFile.all").should("have.length", 0);
  expectWrites();
}

/**
 * Confirm removal and check the remaining tab and the refreshed PR.
 * @returns {void} Verifies only the selected file was removed.
 */
export function deleteFile() {
  start();
  promptDelete();
  cy.contains(`${dialog} button`, "Delete file").click();
  cy.wait(["@remove", "@changes"]);
  cy.get(dialog).should("not.exist");
  row(original.path).should("not.exist");
  cy.get(tabs)
    .should("have.length", 1)
    .and("have.attr", "title", added.filename)
    .and("have.attr", "aria-selected", "true");
  expectChange(original.path, "Deleted");
  expectWrites(0, 1);
}

/**
 * Attempt both destructive actions and check the original document survives.
 * @param {string} message - Expected inline and dialog error.
 * @returns {void} Checks the rename and deletion are both blocked.
 */
function expectBlocked(message) {
  submitRename();
  cy.get(error).should("contain.text", message);
  cy.get(rename).type("{esc}");
  promptDelete();
  cy.contains(`${dialog} button`, "Delete file").click();
  cy.get(`${dialog} [role="alert"]`).should("contain.text", message);
  cy.contains(`${dialog} button`, "Cancel").click();
  row(original.path).should("have.attr", "aria-current", "true");
  expectWrites();
}

/**
 * Edit the source locally before attempting a rename and deletion.
 * @returns {void} Verifies the draft survives without a remote lookup.
 */
export function protectUnsavedFile() {
  start();
  cy.get(source).type("{end}!");
  expectBlocked(unsaved);
  cy.get(source).should("have.value", contents[original.path] + "!");
  cy.get("@branchFile.all").should("have.length", 0);
  cy.get('button[aria-label="Undo edit"]').click();
  expectActive(original);
}

/**
 * Replace the source blob on the branch after the directory was displayed.
 * @returns {void} Checks each action independently verifies the live file.
 */
export function protectChangedFile() {
  start({ remote: changed });
  expectBlocked(stale);
  cy.get("@branchFile.all").should("have.length", 2);
  expectActive(original);
}

/**
 * Open a session with repository push permission disabled.
 * @returns {void} Checks the root action and both context menu triggers are absent.
 */
export function hideReadOnlyActions() {
  cy.intercept(
    { method: "GET", pathname: "/api/git/repo" },
    { body: readOnly },
  );
  start();
  cy.get(source).should("have.attr", "readonly");
  cy.get(create).should("not.exist");
  for (const path of ["reports", original.path]) {
    row(path).should("not.have.attr", "aria-haspopup");
    row(path).rightclick();
    cy.get('[role="menu"]').should("not.exist");
  }
  expectWrites();
}
