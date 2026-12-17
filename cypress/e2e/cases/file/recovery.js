import { openEditor, source } from "../../../support/editor.js";
import { mockPublication } from "../../../support/chat.js";
import { visitSession } from "../../../support/files.js";
import { mockEmptyTree } from "../../../support/sessions.js";
import { editorWorkspace, plain } from "../../../fixtures/git/editor.js";
import { session } from "../../../fixtures/git/changes.js";
import { other } from "../../../fixtures/git/tabs.js";
import {
  local,
  remote,
  remoteBlob,
  remoteHead,
} from "../../../fixtures/git/recovery.js";
import draft from "../../../fixtures/chat/draft.json";
import created from "../../../fixtures/git/session-created.json";

const dialog = 'dialog[aria-labelledby="file-dialog-title"]';
const tab = `[role="tab"][title="${plain.path}"]`;
const indicator = `${tab} [aria-label="Unsaved changes"]`;
const sidebar = `[aria-label="Session list"] button[aria-label*="Session #${session.number},"]`;

/**
 * Edit the original text and check both locations that advertise a pending draft.
 * @returns {void} Verifies the local buffer and visible activity indicators.
 */
function editFile() {
  source(plain).should("have.value", plain.text).type("{moveToEnd}!");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
  cy.get(sidebar).contains("span", "Unsaved files").should("be.visible");
}

/**
 * Choose a response to the last tab's unsaved changes prompt.
 * @param {string} action - Dialog button label.
 * @returns {void} Checks the correct filename and session before acting.
 */
function closeDirtyTab(action) {
  cy.get(`button[aria-label="Close ${plain.path}"]`).click();
  cy.get(dialog)
    .should("be.visible")
    .within(() => {
      cy.contains("h2", "Save changes to field log.txt?").should("be.visible");
      cy.contains("p", `session #${session.number}`).should("be.visible");
      cy.contains("button", action).click();
    });
}

/**
 * Reopen the closed file from Changes and verify its persisted value.
 * @param {object} expected - File version expected from the broker.
 * @returns {void} Checks the old draft and undo history have gone.
 */
function reopenFile(expected) {
  cy.get(dialog).should("not.exist");
  cy.get(tab).should("not.exist");
  cy.get(sidebar).should("not.contain.text", "Unsaved files");
  cy.get(`#drawer-changes button[title="${plain.path}"]`).click();
  cy.wait("@editorFile");
  source(plain).should("have.value", expected.text);
  cy.get(indicator).should("not.exist");
  cy.get('button[aria-label="Undo edit"]').should("not.exist");
}

/**
 * Check the browser's cancelable navigation event without actually leaving the page.
 * @param {boolean} blocked - Whether the application should request a warning.
 * @returns {void} Checks the event after all unload handlers have run.
 */
function expectUnloadWarning(blocked) {
  cy.window().then((win) => {
    const event = new win.Event("beforeunload", { cancelable: true });
    win.dispatchEvent(event);
    expect(event.defaultPrevented, "unload warning requested").to.equal(
      blocked,
    );
  });
}

/**
 * Cancel the close prompt and keep editing the same document.
 * @returns {void} Verifies the draft is still dirty and no save was attempted.
 */
export function cancelClose() {
  openEditor([plain]);
  editFile();
  closeDirtyTab("Cancel");
  cy.get(dialog).should("not.exist");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
  cy.get(sidebar).should("contain.text", "Unsaved files");
  cy.get("@preflight.all").should("have.length", 0);
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Discard the local draft without publishing.
 * @returns {void} Checks reopening retrieves the original contents.
 */
export function discardOnClose() {
  openEditor([plain]);
  editFile();
  closeDirtyTab("Discard");
  reopenFile(plain);
  cy.get("@preflight.all").should("have.length", 0);
  cy.get("@save.all").should("have.length", 0);
  expectUnloadWarning(false);
}

/**
 * Delay the commit so the close action cannot silently drop an in-flight edit.
 * @returns {void} Checks that the dialog waits for confirmation and the edit persists.
 */
export function saveOnClose() {
  const release = Promise.withResolvers();
  openEditor([plain], { edit: local, release: release.promise });
  editFile();
  closeDirtyTab("Save");
  cy.wait("@preflight");
  cy.get(`${dialog}[aria-busy="true"] button`)
    .should("have.length", 3)
    .and("be.disabled");
  cy.get(tab).should("exist");
  cy.then(() => release.resolve());
  cy.wait(["@save", "@changes"]);
  reopenFile(local);
  cy.get("@save.all").should("have.length", 1);
  expectUnloadWarning(false);
}

/**
 * Navigate away from a dirty workspace and back, then undo the only edit.
 * @returns {void} Checks the warning includes inactive sessions and clears on undo.
 */
export function retainAcrossSessions() {
  const pull = `/api/git/pulls/${other.number}`;
  cy.intercept("GET", pull, { body: other });
  cy.intercept("GET", `${pull}/files`, { fixture: "git/files-empty.json" }).as(
    "otherChanges",
  );
  openEditor([plain]);
  expectUnloadWarning(false);
  editFile();
  expectUnloadWarning(true);
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.wait("@otherChanges");
  cy.get(tab).should("not.exist");
  cy.get(sidebar)
    .should("contain.text", "Unsaved files")
    .and("not.have.attr", "aria-current");
  expectUnloadWarning(true);
  cy.get(sidebar).click();
  cy.wait("@changes");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
  cy.get('button[aria-label="Undo edit"]').click();
  source(plain).should("have.value", plain.text);
  cy.get(sidebar).should("not.contain.text", "Unsaved files");
  expectUnloadWarning(false);
}

/**
 * Return another blob SHA on the live branch after loading the original commit.
 * @returns {void} Verifies the stale save stops before publication.
 */
export function rejectStaleSave() {
  cy.intercept(
    {
      middleware: true,
      method: "GET",
      pathname: "/api/git/file",
      query: { path: plain.path, ref: session.head_branch },
    },
    (req) => req.reply({ body: remoteBlob }),
  ).as("stale");
  openEditor([plain]);
  editFile();
  cy.contains("button", "Save changes").click();
  cy.wait("@stale");
  cy.contains(
    "The file changed in the repository. Your draft is preserved",
  ).should("be.visible");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
  cy.contains("button", "Save changes").should("be.enabled");
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Fail the first publish from the close dialog and retry via the toolbar.
 * @returns {void} Verifies the same local text reaches the successful second attempt.
 */
export function retryFailedSave() {
  cy.intercept(
    {
      middleware: true,
      method: "POST",
      pathname: "/api/git/publish",
      times: 1,
    },
    (req) => req.reply({ statusCode: 503, fixture: "git/unavailable.json" }),
  ).as("failedSave");
  openEditor([plain], { edit: local });
  editFile();
  closeDirtyTab("Save");
  cy.wait("@failedSave")
    .its("request.body.files")
    .should("deep.equal", { [plain.path]: local.text });
  cy.get(dialog).should("not.exist");
  cy.contains("Could not save this file. Your draft is preserved.").should(
    "be.visible",
  );
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
  cy.contains("button", "Save changes").click();
  cy.wait(["@save", "@changes"]);
  cy.get("@preflight.all").should("have.length", 2);
  cy.get("@save.all").should("have.length", 1);
  cy.contains("button", "Saved").should("be.disabled");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("not.exist");
}

/**
 * Advance the remote head on the next poll, optionally holding its file response.
 * @param {Promise<void>} [release] - Gate the second read to simulate a slow broker.
 * @returns {void} Waits until the browser has requested the new revision.
 */
function startRefresh(release) {
  const { details, changes, blobs } = editorWorkspace([plain]);
  const pull = `/api/git/pulls/${details.number}`;
  const started = Promise.withResolvers();
  cy.clock(Date.now(), ["setInterval", "clearInterval"]);
  mockEmptyTree();
  cy.intercept("GET", pull, (req) => req.reply({ body: details }));
  cy.intercept("GET", `${pull}/files`, { body: changes }).as("changes");
  const file = { method: "GET", pathname: "/api/git/file" };
  cy.intercept(
    { ...file, query: { path: plain.path, ref: details.head_sha } },
    { body: blobs[plain.path] },
  );
  cy.intercept(
    { ...file, query: { path: plain.path, ref: remoteHead } },
    async (req) => {
      started.resolve();
      await release;
      req.reply({ body: remoteBlob });
    },
  ).as("remoteFile");
  visitSession();
  source(plain).should("have.value", plain.text).type("{moveToEnd}?");
  cy.get('button[aria-label="Undo edit"]').click();
  source(plain).should("have.value", plain.text);
  cy.get('button[aria-label="Redo edit"]').should("be.enabled");
  cy.then(() => {
    details.head_sha = remoteHead;
  });
  cy.tick(30000);
  cy.then(() => started.promise);
}

/**
 * Allow a clean document to follow a commit on the remote branch.
 * @returns {void} Checks that the refreshed text is the clean history baseline.
 */
export function refreshCleanFile() {
  startRefresh();
  cy.wait("@remoteFile");
  source(plain).should("have.value", remote.text);
  cy.get(indicator).should("not.exist");
  cy.contains("button", "Save changes").should("be.disabled");
  cy.get('button[aria-label="Undo edit"]').should("not.exist");
}

/**
 * Type after the refresh request starts but before it completes.
 * @returns {void} Checks the late response flags a conflict without replacing the draft.
 */
export function preserveInFlightEdit() {
  const release = Promise.withResolvers();
  startRefresh(release.promise);
  editFile();
  cy.then(() => release.resolve());
  cy.wait("@remoteFile");
  cy.contains(
    '[role="status"]',
    "The branch changed in the repository. Your local draft has been preserved.",
  ).should("be.visible");
  source(plain).should("have.value", local.text);
  cy.get(indicator).should("be.visible");
}

/**
 * Generate a new PR and immediately save a manual edit against its confirmed blob.
 * @returns {void} Verifies the first branch read is the save preflight and both commits succeed.
 */
export function editPublishedFile() {
  const [path, text] = Object.entries(draft.draft.files)[0];
  const edit = { path, text: text + "Reviewed" };
  mockPublication(Promise.resolve(), edit);
  cy.visit("/");
  cy.get('textarea[aria-label="Describe a change"]').type(
    "Write a coastal report",
  );
  cy.get('button[aria-label="Send (Enter)"]').click();
  cy.wait("@publish");
  cy.location("pathname").should("eq", `/${created.number}`);
  source(edit).should("have.value", text).and("not.have.attr", "readonly");
  cy.get("@preflight.all").should("have.length", 0);
  source(edit).type("{moveToEnd}Reviewed");
  cy.contains("button", "Save changes").click();
  cy.wait(["@preflight", "@manualSave"]);
  cy.contains("button", "Saved").should(
    "have.attr",
    "title",
    `Saved to session #${created.number}`,
  );
  source(edit).should("have.value", edit.text);
  cy.get('[aria-label="Open files"] [aria-label="Unsaved changes"]').should(
    "not.exist",
  );
  cy.get("@preflight.all").should("have.length", 1);
  cy.get("@publish.all").should("have.length", 2);
}
