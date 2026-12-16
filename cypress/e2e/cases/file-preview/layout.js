import {
  mockNarrativePreview,
  openEditor,
  source,
} from "../../../support/editor.js";
import { mockConfig } from "../../../support/config.js";
import { mockPublication } from "../../../support/chat.js";
import {
  narrative,
  reportSchema,
  storySchema,
} from "../../../fixtures/git/editor.js";
import created from "../../../fixtures/git/session-created.json";
import reply from "../../../fixtures/chat/draft.json";

const frame = "#previewFrame";
const preview = '[role="region"][aria-label="Preview"]';
const toggle = 'button[aria-controls="file-edit-pane"]';
const pane = "#file-edit-pane";
const handle = '[role="separator"][aria-label="Resize preview"]';
const loader = `${preview} [role="status"]`;
const dirty = '[aria-label="Open files"] [aria-label="Unsaved changes"]';
const text = narrative.text.replaceAll("\r\n", "\n");
const keys = Cypress.Keyboard.Keys;

/**
 * Locate a control in the same-origin preview after its document loads.
 * @param {string} selector - Selector inside the preview.
 * @returns {Cypress.Chainable} The preview control.
 */
function inside(selector) {
  return cy
    .get(frame)
    .its("0.contentDocument.body")
    .should("not.be.empty")
    .then(cy.wrap)
    .find(selector);
}

/**
 * Open a fixture story and wait for the initial editor message.
 * @param {boolean} [writable] - Whether the fixture repository allows edits.
 * @returns {void} Checks the initialized preview before interacting with it.
 */
function openPreview(writable = true) {
  openEditor([narrative], { writable });
  cy.wait("@preview");
  cy.get(frame)
    .should("be.visible")
    .and("have.attr", "title", `Preview of ${narrative.path}`);
  inside("textarea").should("have.value", text);
  cy.get(loader).should("not.exist");
}

/**
 * Open the source pane and confirm the underlying story.
 * @returns {void} Checks the normalized source text.
 */
function showSource() {
  cy.get(toggle).click();
  cy.get("#file-mode-source").click();
  source(narrative).should("have.value", text);
}

/**
 * Check the separator's accessible value and the actual editing column width.
 * @param {number} percent - Expected share of the split.
 * @returns {void} Verifies the split after layout and pixel rounding.
 */
function expectSplit(percent) {
  cy.get(handle).should("have.attr", "aria-valuenow", String(percent));
  cy.get(pane).should(($pane) => {
    const column = $pane[0].parentElement;
    const width = column.parentElement.getBoundingClientRect().width;
    expect(column.getBoundingClientRect().width).to.be.closeTo(
      (width * percent) / 100,
      1,
    );
  });
  cy.get(frame).should("be.visible");
}

/**
 * Use both controls for returning to full-width preview.
 * @returns {void} Checks active mode, content, focus restoration and iframe reuse.
 */
export function toggleEditor() {
  openPreview();
  cy.get(pane).should("not.exist");
  cy.get(toggle)
    .should("contain.text", "Edit File")
    .and("have.attr", "aria-expanded", "false");
  cy.get(toggle).click();
  cy.get("#file-mode-editor").should("have.attr", "aria-selected", "true");
  cy.get("#file-mode-content eox-jsonform")
    .shadow()
    .find("textarea:visible")
    .should("have.value", text);
  cy.get("#file-mode-source").click();
  source(narrative).should("have.value", text);
  cy.get("#file-mode-source").should("have.attr", "aria-selected", "true");
  cy.get('button[aria-label="Close source pane and show preview"]').click();
  cy.get(pane).should("not.exist");
  cy.get(toggle).should("have.focus").click();
  cy.get("#file-mode-editor").should("have.attr", "aria-selected", "true");
  cy.get(toggle).click();
  cy.get(pane).should("not.exist");
  cy.get(frame).should("be.visible");
  cy.get("@preview.all").should("have.length", 1);
}

/**
 * Drag across the workspace using coordinates relative to the real panel.
 * @returns {void} Verifies bounds, a mid-range drag and the end of capture.
 */
export function resizeByPointer() {
  openPreview();
  cy.get('button[aria-label="Minimize chat"]').click();
  showSource();
  expectSplit(40);
  cy.get(handle).then(($handle) => {
    const { left, width } = $handle[0].parentElement.getBoundingClientRect();
    const pointer = {
      eventConstructor: "PointerEvent",
      pointerId: 1,
      pointerType: "mouse",
    };
    cy.get(handle).trigger("pointerdown", { ...pointer, buttons: 1 });
    for (const [fraction, expected] of [
      [0.1, 25],
      [0.9, 75],
      [0.5, 50],
    ]) {
      cy.get(handle).trigger("pointermove", {
        ...pointer,
        buttons: 1,
        clientX: left + width * fraction,
      });
      expectSplit(expected);
    }
    cy.get(handle).trigger("pointerup", pointer);
    cy.get(handle).trigger("pointermove", { ...pointer, clientX: left });
    expectSplit(50);
  });
}

/**
 * Move the focused separator with step keys and absolute position keys.
 * @returns {void} Checks advertised limits and prevents overstepping either end.
 */
export function resizeByKeyboard() {
  openPreview();
  showSource();
  expectSplit(40);
  cy.get(handle).should("have.attr", "aria-valuemin", "25");
  cy.get(handle).should("have.attr", "aria-valuemax", "75");
  cy.get(handle).focus();
  for (const [key, value] of [
    [keys.RIGHT, 45],
    [keys.LEFT, 40],
    [keys.END, 75],
    [keys.RIGHT, 75],
    [keys.HOME, 25],
    [keys.LEFT, 25],
  ]) {
    cy.press(key);
    expectSplit(value);
  }
}

/**
 * Resize across the split threshold while editing a story.
 * @returns {void} Checks the hidden preview survives narrow layout and reappears.
 */
export function collapseNarrowSplit() {
  openPreview();
  showSource();
  cy.viewport(619, 900);
  cy.contains('[aria-label="Workspace view"] button', "Files").click();
  cy.get(pane).should("be.visible");
  cy.get(handle).should("not.exist");
  cy.get(frame).should("not.be.visible");
  source(narrative).type("{moveToEnd}!");
  cy.get(toggle).click();
  cy.get(pane).should("not.exist");
  cy.get(frame).should("be.visible");
  inside("textarea").should("have.value", text + "!");
  cy.get(toggle).click();
  cy.viewport(620, 900);
  expectSplit(40);
  cy.get('button[aria-label="Undo edit"]').click();
  inside("textarea").should("have.value", text);
  cy.get(dirty).should("not.exist");
  cy.get("@preview.all").should("have.length", 1);
}

/**
 * Exercise both directions of the editor/preview message protocol.
 * @returns {void} Checks the preview's history flags and corresponding source values.
 */
export function exchangeUpdates() {
  openPreview();
  showSource();
  inside("#undo").should("be.disabled");
  inside("#redo").should("be.disabled");
  source(narrative).type("{moveToEnd}A");
  inside("textarea")
    .should("have.value", text + "A")
    .type("{moveToEnd}B");
  inside("#apply").click();
  source(narrative).should("have.value", text + "AB");
  cy.contains(preview, "includes unsaved edits").should("be.visible");
  inside("#undo").should("be.enabled").click();
  source(narrative).should("have.value", text + "A");
  inside("textarea").should("have.value", text + "A");
  inside("#redo").should("be.enabled").click();
  source(narrative).should("have.value", text + "AB");
  inside("textarea").should("have.value", text + "AB");
  inside("#redo").should("be.disabled");
  cy.get('button[aria-label="Undo edit"]').click();
  cy.get('button[aria-label="Undo edit"]').click();
  inside("textarea").should("have.value", text);
  cy.get(dirty).should("not.exist");
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Request a loading badge from the live iframe and dismiss it.
 * @returns {void} Verifies toggling the loader does not reload or edit the file.
 */
export function toggleLoader() {
  openPreview();
  inside("#start").click();
  cy.get(loader).should("be.visible").and("contain.text", "Loading preview");
  inside("#stop").click();
  cy.get(loader).should("not.exist");
  cy.get(dirty).should("not.exist");
  cy.get("@preview.all").should("have.length", 1);
}

/**
 * Deliver a synthetic edit with explicit sender metadata for rejected-message cases.
 * @param {Window} sender - Source window reported by the event.
 * @param {string} [origin] - Override the normal same-origin sender.
 * @returns {void} Verifies the edit has no effect on source or dirty state.
 */
function expectIgnored(sender, origin) {
  cy.window().then((win) => {
    win.dispatchEvent(
      new win.MessageEvent("message", {
        source: sender,
        origin: origin ?? win.location.origin,
        data: {
          type: "SCHEMA_DATA_PREVIEW_UPDATE",
          detail: { Story: "Unexpected edit" },
        },
      }),
    );
  });
  source(narrative).should("have.value", text);
  cy.get(dirty).should("not.exist");
}

/**
 * Vary each sender check independently while the correct preview is mounted.
 * @returns {void} Checks a legitimate edit still works after both rejected events.
 */
export function ignoreUntrustedMessages() {
  openPreview();
  showSource();
  cy.get(frame).then(([element]) => {
    expectIgnored(element.contentWindow, "https://other.example");
    expectIgnored(element.ownerDocument.defaultView);
  });
  inside("textarea").type("{moveToEnd}Accepted");
  inside("#apply").click();
  source(narrative).should("have.value", text + "Accepted");
  cy.get('button[aria-label="Undo edit"]').click();
  cy.get(dirty).should("not.exist");
}

/**
 * Close and reopen the same path before delivering an old iframe's queued edit.
 * @returns {void} Checks the replacement preview has a distinct window and a clean file.
 */
export function ignoreClosedFrame() {
  openPreview();
  cy.get(frame).then(([element]) => {
    const oldWindow = element.contentWindow;
    cy.get(`button[aria-label="Close ${narrative.path}"]`).click();
    cy.get(frame).should("not.exist");
    cy.get(`#drawer-changes button[title="${narrative.path}"]`).click();
    cy.wait("@preview");
    inside("textarea").should("have.value", text);
    cy.get(frame).its("0.contentWindow").should("not.equal", oldWindow);
    showSource();
    expectIgnored(oldWindow);
  });
}

/**
 * Attempt a preview update even though the broker reports no push permission.
 * @returns {void} Checks both editing surfaces and the absence of writes.
 */
export function inspectReadOnly() {
  openPreview(false);
  cy.get(toggle).should("contain.text", "Inspect File");
  showSource();
  source(narrative).should("have.attr", "readonly");
  inside("textarea").should("have.attr", "readonly");
  for (const id of ["apply", "undo", "redo"])
    inside(`#${id}`).should("be.disabled");
  cy.get(frame).then(([element]) => {
    expectIgnored(element.contentWindow);
  });
  cy.contains("button", "Save changes").should("not.exist");
  cy.get("@save.all").should("have.length", 0);
}

/**
 * Let publication finish before releasing the schema for the newly created PR.
 * @returns {void} Checks the original preview document survives both transitions.
 */
export function preservePublishedPreview() {
  const publish = Promise.withResolvers();
  const requested = Promise.withResolvers();
  const schema = Promise.withResolvers();
  const [path, report] = Object.entries(reply.draft.files)[0];
  cy.viewport(1600, 900);
  mockConfig({}, [reportSchema]);
  mockNarrativePreview();
  mockPublication(publish.promise);
  cy.intercept("GET", reportSchema.url, async (req) => {
    requested.resolve();
    await schema.promise;
    req.reply({ body: storySchema });
  }).as("storySchema");
  cy.visit("/");
  cy.get('textarea[aria-label="Describe a change"]').type(
    "Write a coastal report",
  );
  cy.get('button[aria-label="Send (Enter)"]').click();
  cy.wait("@preview");
  inside("textarea").should("have.value", report).and("have.attr", "readonly");
  cy.get(frame).should("have.attr", "title", `Preview of ${path}`);
  cy.get(frame).then(([element]) => {
    const original = element.contentDocument;
    cy.then(() => publish.resolve());
    cy.wait("@publish");
    cy.then(() => requested.promise);
    cy.location("pathname").should("eq", `/${created.number}`);
    cy.get(frame).its("0.contentDocument").should("equal", original);
    cy.get(toggle).should("be.disabled");
    cy.then(() => schema.resolve());
    cy.wait("@storySchema");
    cy.get(toggle).should("be.enabled").click();
    cy.get("#file-mode-content eox-jsonform")
      .shadow()
      .find("textarea:visible")
      .should("have.value", report);
    cy.get(frame).its("0.contentDocument").should("equal", original);
    inside("textarea").should("not.have.attr", "readonly");
    cy.get("@preview.all").should("have.length", 1);
  });
}
