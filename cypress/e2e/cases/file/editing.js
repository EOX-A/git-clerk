import { openEditor } from "../../../support/editor.js";
import {
  plain,
  unknown,
  markdown,
  catalogue,
  narrative,
  binary,
  invalid,
  oversized,
} from "../../../fixtures/git/editor.js";
import { session } from "../../../fixtures/git/changes.js";
import { other } from "../../../fixtures/git/tabs.js";
import repository from "../../../fixtures/git/repository.json";

const undo = 'button[aria-label="Undo edit"]';
const redo = 'button[aria-label="Redo edit"]';
const dirty = '[aria-label="Open files"] [aria-label="Unsaved changes"]';
const save = /^(Save changes|Saved|Saving…)$/;

/**
 * Locate the source editor for a specific repository path.
 * @param {object} file - File fixture.
 * @returns {Cypress.Chainable} Source textarea.
 */
function source(file) {
  return cy.get(`textarea[aria-label="Source for ${file.path}"]`);
}

/**
 * Select a tab by its full path.
 * @param {object} file - Open file fixture.
 * @returns {void} Clicks the tab.
 */
function selectFile(file) {
  cy.get(
    `[aria-label="Open files"] [role="tab"][title="${file.path}"]`,
  ).click();
}

/**
 * Send a platform shortcut to the focused editor without invoking browser Save Page.
 * @param {object} file - Active document.
 * @param {string} key - Letter pressed.
 * @param {object} modifiers - Keyboard modifier flags.
 * @returns {void} Dispatches a bubbling keydown through the editor.
 */
function shortcut(file, key, modifiers) {
  source(file).focus();
  source(file).trigger("keydown", {
    eventConstructor: "KeyboardEvent",
    key,
    ...modifiers,
  });
}

/**
 * Confirm the editor is clean and the expected commit reached the PR.
 * @returns {void} Checks exactly one preflight, write and successful UI transition.
 */
function expectSaved() {
  cy.wait(["@preflight", "@save", "@changes"]);
  cy.contains("button", "Saved")
    .should("be.disabled")
    .and("have.attr", "title", `Saved to session #${session.number}`);
  cy.get(dirty).should("not.exist");
  cy.get("@preflight.all").should("have.length", 1);
  cy.get("@save.all").should("have.length", 1);
}

/**
 * Inspect the source-only UI for ordinary text, Markdown and an unknown extension.
 * @returns {void} Verifies each document has the expected contents and no form tab.
 */
export function openSourceFiles() {
  openEditor([plain, markdown, unknown]);
  for (const file of [plain, markdown, unknown]) {
    selectFile(file);
    source(file).should("be.visible").and("have.value", file.text);
    cy.contains("#file-edit-pane", "Source").should("be.visible");
    cy.get('[aria-label="Editing mode"]').should("not.exist");
    cy.contains("button", "Save changes").should("be.disabled");
  }
}

/**
 * Locate the name input inside the real EOX form component.
 * @returns {Cypress.Chainable} Catalogue name field.
 */
function nameField() {
  return cy
    .get("#file-mode-content eox-jsonform")
    .shadow()
    .find('input[type="text"]:visible');
}

/**
 * Carry a source change into Editor and a form change back to Source before saving.
 * @returns {void} Confirms the committed JSON retains the original newline convention.
 */
export function editCatalogue() {
  const fromSource = '{"name":"Ocean"}';
  const text = JSON.stringify({ name: "Ocean catalogue" }, null, 2);
  openEditor([catalogue], { edit: { path: catalogue.path, text } });
  cy.get("#file-mode-source").should("have.attr", "aria-selected", "true");
  source(catalogue).should("have.value", catalogue.text);
  source(catalogue).clear();
  source(catalogue).type(fromSource, { parseSpecialCharSequences: false });
  cy.get("#file-mode-editor").click();
  nameField().should("have.value", "Ocean");
  nameField().type("{end} catalogue");
  nameField().blur();
  cy.get("#file-mode-source").click();
  source(catalogue).should("have.value", text);
  cy.get("#file-mode-editor").click();
  nameField().should("have.value", "Ocean catalogue");
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Inspect the breadcrumb, byte size, clipboard payload and revision permalink.
 * @returns {void} Checks the file URL without navigating away from the workspace.
 */
export function inspectFileDetails() {
  openEditor([plain]);
  const copy = 'button[aria-label="Copy file path"]';
  cy.get(copy)
    .parent()
    .within(() => {
      cy.get(`span[title="${plain.path}"]`).should("have.text", plain.path);
      cy.contains("span", `${new Blob([plain.text]).size} B`).should(
        "be.visible",
      );
    });
  cy.window().then(({ document, navigator }) => {
    if (document.featurePolicy) {
      cy.stub(document.featurePolicy, "allowsFeature")
        .withArgs("clipboard-write")
        .returns(true);
    }
    cy.stub(navigator.clipboard, "writeText").resolves().as("copyPath");
    cy.stub(document, "execCommand").returns(false);
  });
  cy.get(copy).click();
  cy.get("@copyPath").should("have.been.calledOnceWithExactly", plain.path);
  cy.contains('[role="status"]', "File path copied").should("be.visible");
  cy.get('button[aria-label="More file actions"]').click();
  cy.contains('a[role="menuitem"]', "View file in repository")
    .should(
      "have.attr",
      "href",
      `${repository.html_url}/blob/${session.head_sha}/notes/field%20log.txt`,
    )
    .and("have.attr", "target", "_blank");
}

/**
 * Open the file without repository push permission.
 * @returns {void} Checks the read-only status and absence of save requests.
 */
export function inspectReadOnly() {
  openEditor([plain], { writable: false });
  source(plain).should("have.attr", "readonly");
  cy.contains("span", "Read-only · No write access").should("be.visible");
  cy.contains("button", save).should("not.exist");
  shortcut(plain, "s", { ctrlKey: true });
  cy.get("@preflight.all").should("have.length", 0);
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Save an edited text file with a keyboard shortcut, then try saving unchanged text.
 * @param {object} modifiers - Control or Command key.
 * @returns {void} Checks that only the edited document reaches the broker.
 */
function saveByShortcut(modifiers) {
  const edit = { path: plain.path, text: plain.text + "!" };
  openEditor([plain], { edit });
  source(plain).should("have.value", plain.text);
  shortcut(plain, "s", modifiers);
  cy.get("@preflight.all").should("have.length", 0);
  source(plain).type("{end}!");
  shortcut(plain, "s", modifiers);
  expectSaved();
  shortcut(plain, "s", modifiers);
  source(plain).should("have.value", edit.text);
  cy.get("@preflight.all").should("have.length", 1);
  cy.get("@save.all").should("have.length", 1);
}

/**
 * Exercise the Control shortcut.
 * @returns {void} Verifies Ctrl+S.
 */
export function saveWithControl() {
  saveByShortcut({ ctrlKey: true });
}

/**
 * Exercise the Command shortcut.
 * @returns {void} Verifies Cmd+S.
 */
export function saveWithCommand() {
  saveByShortcut({ metaKey: true });
}

/**
 * Hold the commit while trying both save shortcuts again.
 * @returns {void} Confirms the busy state prevents a second write.
 */
export function preventDuplicateSave() {
  const release = Promise.withResolvers();
  const edit = { path: plain.path, text: plain.text + "!" };
  openEditor([plain], { edit, release: release.promise });
  source(plain).type("{end}!");
  cy.contains("button", "Save changes").click();
  cy.contains("button", "Saving…").should("be.disabled");
  shortcut(plain, "s", { ctrlKey: true });
  shortcut(plain, "s", { metaKey: true });
  cy.then(() => release.resolve());
  expectSaved();
}

/**
 * Move between two edited documents and restore each from its own undo stack.
 * @returns {void} Checks independent histories across tab and session navigation.
 */
export function navigateHistory() {
  const pull = `/api/git/pulls/${other.number}`;
  cy.intercept("GET", pull, { body: other });
  cy.intercept("GET", `${pull}/files`, { fixture: "git/files-empty.json" }).as(
    "otherChanges",
  );
  openEditor([plain, unknown]);
  source(plain).type("{end}!");
  selectFile(unknown);
  source(unknown).type("{end}?");
  cy.get(dirty).should("have.length", 2);
  cy.get(undo).click();
  source(unknown).should("have.value", unknown.text);
  cy.get(dirty).should("have.length", 1);
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.wait("@otherChanges");
  cy.get(dirty).should("not.exist");
  cy.contains('[aria-label="Session list"] button', session.title).click();
  cy.wait("@changes");
  source(unknown).should("have.value", unknown.text);
  cy.get(redo).should("be.enabled");
  selectFile(plain);
  source(plain).should("have.value", plain.text + "!");
  cy.get(undo).click();
  cy.get(dirty).should("not.exist");
  cy.get(redo).click();
  source(plain).should("have.value", plain.text + "!");
  selectFile(unknown);
  cy.get(redo).click();
  source(unknown).should("have.value", unknown.text + "?");
  cy.get(dirty).should("have.length", 2);
}

/**
 * Traverse a single history step using each supported platform shortcut.
 * @returns {void} Checks that each key updates the stored history and save state.
 */
export function useHistoryShortcuts() {
  openEditor([plain]);
  source(plain).type("{end}!");
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }]) {
    shortcut(plain, "z", modifiers);
    source(plain).should("have.value", plain.text);
    cy.contains("button", "Save changes").should("be.disabled");
    shortcut(plain, "z", { ...modifiers, shiftKey: true });
    source(plain).should("have.value", plain.text + "!");
  }
  shortcut(plain, "z", { ctrlKey: true });
  shortcut(plain, "y", { ctrlKey: true });
  source(plain).should("have.value", plain.text + "!");
  cy.get(redo).should("be.disabled");
}

/**
 * Let the local preview echo LF-normalized Markdown and open both editing modes.
 * @returns {void} Checks that no phantom history step or commit is created.
 */
export function openNarrative() {
  openEditor([narrative]);
  cy.wait("@preview");
  const normalized = narrative.text.replaceAll("\r\n", "\n");
  cy.get("#previewFrame")
    .its("0.contentDocument.body")
    .should(($body) => {
      expect($body.querySelector("textarea")?.value).to.equal(normalized);
    });
  cy.contains("button", "Edit File").click();
  cy.get("#file-mode-editor").should("have.attr", "aria-selected", "true");
  cy.get("#file-mode-content eox-jsonform")
    .shadow()
    .find("textarea:visible")
    .should("have.value", normalized);
  cy.get("#file-mode-source").click();
  source(narrative).should("have.value", normalized);
  cy.get(dirty).should("not.exist");
  cy.get(undo).should("not.exist");
  cy.contains("button", "Save changes").should("be.disabled");
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Replace a Windows-style document using the browser's LF-only textarea.
 * @returns {void} Checks the outgoing bytes retain the original CRLF delimiters.
 */
export function preserveLineEndings() {
  const file = { path: plain.path, text: "A\r\nB\r\n" };
  openEditor([file], { edit: { path: file.path, text: "A\r\nC\r\n" } });
  source(file).should("have.value", "A\nB\n");
  source(file).type("{selectall}A{enter}C{enter}");
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Remove a newline without losing the remaining Markdown line breaks.
 * @returns {void} Checks the exact file content in the publish request.
 */
export function removeFinalNewline() {
  openEditor([markdown], {
    edit: { path: markdown.path, text: markdown.text.slice(0, -1) },
  });
  source(markdown).type("{moveToEnd}{backspace}");
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Append a newline to a file that originally ended with a character.
 * @returns {void} Verifies a final newline alone counts as an edit.
 */
export function addFinalNewline() {
  openEditor([plain], { edit: { path: plain.path, text: plain.text + "\n" } });
  source(plain).type("{moveToEnd}{enter}");
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Verify an unavailable document has an explanation and a safe permalink.
 * @param {object} file - Unreadable Git blob.
 * @param {string} message - Expected explanation.
 * @returns {void} Ensures neither an editor nor save controls are present.
 */
function expectUnavailable(file, message) {
  openEditor([file]);
  cy.contains("p", message)
    .should("be.visible")
    .within(() => {
      cy.contains("a", "Open it in the repository.")
        .should(
          "have.attr",
          "href",
          `${repository.html_url}/blob/${session.head_sha}/${file.path}`,
        )
        .and("have.attr", "target", "_blank");
    });
  cy.get("#file-edit-pane").should("not.exist");
  cy.contains("button", save).should("not.exist");
}

/**
 * Open a file containing a NUL byte.
 * @returns {void} Checks binary rejection.
 */
export function showBinary() {
  expectUnavailable(binary, "This file is binary or is not UTF-8 text.");
}

/**
 * Open text containing an invalid UTF-8 byte.
 * @returns {void} Checks decoding failure.
 */
export function showInvalidEncoding() {
  expectUnavailable(invalid, "This file is binary or is not UTF-8 text.");
}

/**
 * Open a text blob reported as one byte above 1 MiB.
 * @returns {void} Checks the size limit.
 */
export function showOversized() {
  expectUnavailable(oversized, "This file is too large to edit here.");
  cy.contains("span", "1 MiB").should("be.visible");
}
