import {
  openEditor,
  source,
  nameField,
  expectSaved,
} from "../../../support/editor.js";
import { editorBlob, narrative } from "../../../fixtures/git/editor.js";
import { session } from "../../../fixtures/git/changes.js";
import {
  record,
  corrected,
  schema,
  path,
  schemaMap,
  schemaUrl,
  stationList,
  survey,
  surveyMap,
  configureSurvey,
} from "../../../fixtures/git/validation.js";

const dialog = 'dialog[aria-labelledby="file-dialog-title"]';
const form = "#file-mode-content eox-jsonform";
const syntaxError =
  "This file isn't valid JSON. Fix it in Source before saving.";
const requiredError = /missing the required property 'name'/i;
const lengthError = /root\.name: .*at least 3 characters/i;

/**
 * Replace the entire JSON source with fixture or deliberately malformed text.
 * @param {string} text - New source contents.
 * @returns {void} Checks the exact unsaved buffer before trying to save.
 */
function replaceSource(text) {
  source(record).clear();
  source(record).type(text, { parseSpecialCharSequences: false });
  source(record).should("have.value", text);
}

/**
 * Submit invalid content and return to the document without a broker write.
 * @param {string|RegExp} error - Expected validation message or field-level error.
 * @returns {void} Verifies validation happens before the branch preflight.
 */
function expectRejected(error) {
  cy.contains("button", "Save changes").click();
  cy.get(dialog)
    .should("be.visible")
    .within(() => {
      cy.contains("h2", "Fix validation errors").should("be.visible");
      cy.contains("li", error).should("be.visible");
      cy.contains("button", "Back to file").click();
    });
  cy.get(dialog).should("not.exist");
  cy.get('[aria-label="Open files"] [aria-label="Unsaved changes"]').should(
    "exist",
  );
  cy.get("@preflight.all").should("have.length", 0);
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Resolve a custom text input and generate enum choices from a separate branch file.
 * @returns {void} Verifies both custom values reach the saved JSON.
 */
export function editConfiguredFields() {
  const edit = {
    path: survey.path,
    text: JSON.stringify(
      { name: "Harbour West", station: "South pier" },
      null,
      2,
    ),
  };
  cy.on("window:before:load", configureSurvey);
  cy.intercept(
    {
      middleware: true,
      method: "GET",
      pathname: "/api/git/file",
      query: { path: stationList.path, ref: session.head_sha },
    },
    (req) => req.reply({ body: editorBlob(stationList) }),
  ).as("stations");
  openEditor([survey], { schemaMap: surveyMap, edit });
  cy.wait("@stations");
  cy.get("#file-mode-editor").click();
  const custom = 'input[aria-label="Survey station name"]';
  cy.get(form).shadow().find(custom).should("have.value", "Harbour");
  cy.get(form).shadow().find(custom).type("{end} West");
  cy.get(form)
    .shadow()
    .find("select:visible option")
    .should(($options) => {
      expect([...$options].map((option) => option.text)).to.include.members([
        "North pier",
        "South pier",
      ]);
    });
  cy.get(form).shadow().find("select:visible").select("South pier");
  cy.get("#file-mode-source").click();
  source(survey).should("have.value", edit.text);
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Edit an output-mapped Story field and check that only raw Markdown is saved.
 * @returns {void} Verifies the wrapper object is not committed to the branch.
 */
export function saveMarkdownField() {
  const text = "# Ocean\r\n\r\n**High tide**";
  openEditor([narrative], { edit: { path: narrative.path, text } });
  cy.wait("@preview");
  cy.contains("button", "Edit File").click();
  cy.get(form)
    .shadow()
    .find("textarea:visible")
    .type("{selectall}# Ocean{enter}{enter}**High tide**");
  cy.contains("button", "Save changes").should("be.enabled");
  cy.get("#file-mode-source").click();
  source(narrative).should("have.value", text.replaceAll("\r\n", "\n"));
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Keep broken source intact and surface the syntax problem in both modes.
 * @returns {void} Checks the form cannot mount or save malformed JSON.
 */
export function rejectMalformedJson() {
  openEditor([record], { schemaMap });
  const broken = '{"name":';
  replaceSource(broken);
  expectRejected(syntaxError);
  cy.get("#file-mode-editor").click();
  cy.contains(
    '#file-mode-content [role="alert"]',
    "Fix it in Source to use the form.",
  ).should("be.visible");
  cy.get(form).should("not.exist");
  expectRejected(syntaxError);
  cy.get("#file-mode-source").click();
  source(record).should("have.value", broken);
}

/**
 * Omit a required property and check that opening the form cannot supply a silent default.
 * @returns {void} Verifies both modes identify the missing field without publishing.
 */
export function rejectMissingName() {
  openEditor([record], { schemaMap });
  replaceSource("{}");
  expectRejected(requiredError);
  cy.get("#file-mode-editor").click();
  nameField().should("be.visible");
  expectRejected(requiredError);
  cy.get("#file-mode-source").click();
  source(record).should("have.value", "{}");
}

/**
 * Reject a short field in source mode, repair the same draft and save it once.
 * @returns {void} Checks the field path, retained input and corrected payload.
 */
export function correctInvalidSource() {
  openEditor([record], { schemaMap, edit: corrected });
  const invalid = '{"name":"A"}';
  replaceSource(invalid);
  expectRejected(lengthError);
  source(record).should("have.value", invalid);
  replaceSource(corrected.text);
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Correct a field directly in the editor after dismissing the validation dialog.
 * @returns {void} Checks that successful revalidation commits only the correction.
 */
export function correctInvalidForm() {
  openEditor([record], { schemaMap, edit: corrected });
  cy.get("#file-mode-editor").click();
  nameField().type("{selectall}A");
  nameField().blur();
  expectRejected(lengthError);
  nameField().should("have.value", "A");
  nameField().type("{selectall}Estuary");
  nameField().blur();
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Refuse a save without a required schema, then retry once edits are undone.
 * @returns {void} Checks Source stays usable and the recovered schema enforces its constraints.
 */
export function retryFailedSchema() {
  cy.intercept("GET", schemaUrl, { body: schema }).as("schema");
  cy.intercept(
    { method: "GET", pathname: schemaUrl, times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  ).as("failedSchema");
  openEditor([record], {
    schemaMap: [{ path, url: schemaUrl }],
    edit: corrected,
  });
  cy.wait("@failedSchema");
  const warning = "The configured editor schema could not be loaded.";
  cy.contains('[role="alert"]', warning).should("be.visible");
  cy.get("#file-mode-editor").should("not.exist");
  source(record).should("have.value", record.text);
  source(record).type("{moveToEnd} ");
  expectRejected("Reload the configured schema before saving this file.");
  cy.contains('[role="alert"]', warning).contains("button", "Retry").click();
  cy.contains(
    '[role="status"]',
    "Close this tab and save or discard its draft before reloading.",
  ).should("be.visible");
  source(record).should("have.value", record.text + " ");
  cy.get("@schema.all").should("have.length", 0);
  cy.get('button[aria-label="Undo edit"]').click();
  source(record).should("have.value", record.text);
  cy.contains('[role="alert"]', warning).contains("button", "Retry").click();
  cy.wait("@schema");
  cy.contains('[role="alert"]', warning).should("not.exist");
  cy.get("#file-mode-editor").should("be.visible");
  replaceSource("{}");
  expectRejected(requiredError);
  replaceSource(corrected.text);
  cy.contains("button", "Save changes").click();
  expectSaved();
}
