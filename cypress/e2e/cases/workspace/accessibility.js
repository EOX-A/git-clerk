import { mockFiles, visitSession } from "../../../support/files.js";
import { openEditor, source } from "../../../support/editor.js";
import { mockChatStream } from "../../../support/chat.js";
import { send } from "../../../support/publishing.js";
import { plain, unknown } from "../../../fixtures/git/editor.js";
import { added, fileResponse } from "../../../fixtures/git/changes.js";
import sessions from "../../../fixtures/git/sessions.json";
import clarification from "../../../fixtures/chat/clarification.json";

const keys = Cypress.Keyboard.Keys;
const options = 'button[aria-label="More file actions"]';

/** Traverses file tabs and menu items and restores focus on Escape. */
export function keyboardMenu() {
  openEditor([plain, unknown]);
  cy.get('[aria-label="Open files"] [aria-selected=true]').focus();
  cy.press(keys.RIGHT);
  cy.get(`[role=tab][title="${unknown.path}"]`)
    .should("have.focus")
    .and("have.attr", "aria-selected", "true");
  source(unknown).should("have.value", unknown.text);
  cy.get(options).focus();
  cy.press(keys.DOWN);
  cy.focused().should("contain.text", "View changes");
  cy.press(keys.END);
  cy.focused().should("contain.text", "View file in repository");
  cy.press(keys.ESC);
  cy.get(options)
    .should("have.focus")
    .and("have.attr", "aria-expanded", "false");
  cy.get(options).click();
  source(unknown).click();
  cy.get("#file-actions-menu").should("not.exist");
}

/** Navigates the account dialog and returns focus to the trigger with Escape. */
export function keyboardDialog() {
  cy.visit("/");
  const trigger = 'button[aria-controls="account-panel"]';
  cy.wait("@sessions");
  cy.get(trigger).click();
  cy.get("#account-panel[role=dialog]").should("be.visible");
  cy.focused().should("have.value", "light");
  cy.press(keys.RIGHT);
  cy.focused().should("have.value", "dark");
  cy.press(keys.ESC);
  cy.get("#account-panel").should("not.exist");
  cy.get(trigger).should("have.focus");
}

/** Set the actual browser preference for both CSS media rules and matchMedia. */
function motion(features) {
  return Cypress.automation("remote:debugger:protocol", {
    command: "Emulation.setEmulatedMedia",
    params: { features },
  });
}

/** Checks reduced-motion loading placeholders and streaming progress. */
export function loadingStates() {
  const list = Promise.withResolvers();
  const file = Promise.withResolvers();
  const stream = mockChatStream();
  cy.then(() => motion([{ name: "prefers-reduced-motion", value: "reduce" }]));
  cy.on("test:after:run", () => motion([]));
  mockFiles({ entries: [added] });
  cy.intercept({ method: "GET", pathname: "/api/git/pulls" }, async (req) => {
    await list.promise;
    req.reply({ body: sessions });
  });
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, async (req) => {
    await file.promise;
    req.reply({ body: fileResponse(added.filename) });
  });
  visitSession();
  cy.get('[aria-label="Session list"][aria-busy=true] .session-placeholder')
    .first()
    .should(([el]) => {
      expect(
        el.ownerDocument.defaultView.getComputedStyle(el, "::after")
          .animationName,
      ).to.equal("none");
    });
  cy.then(() => list.resolve());
  cy.get('[aria-label="Loading file"]')
    .should("be.visible")
    .and("have.css", "animation-name", "none");
  cy.then(() => file.resolve());
  source({ path: added.filename }).should("be.visible");
  cy.get(".session-placeholder").should("not.exist");
  send();
  stream.request();
  cy.get('[aria-label="Session chat"] [role=status] .animate-spin').should(
    "have.css",
    "animation-name",
    "none",
  );
  stream.finish(clarification);
  cy.contains("[role=log]", clarification.message).should("be.visible");
  cy.then(() => motion([]));
}

/** Pauses notification expiry on hover and focus and supports manual dismissal. */
export function toastLifetime() {
  openEditor([plain]);
  cy.clock(Date.now(), ["setTimeout", "clearTimeout"]);
  cy.window().then(({ navigator, document }) => {
    if (document.featurePolicy)
      cy.stub(document.featurePolicy, "allowsFeature")
        .withArgs("clipboard-write")
        .returns(true);
    cy.stub(navigator.clipboard, "writeText").resolves();
    cy.stub(document, "execCommand").returns(false);
  });
  const copy = 'button[aria-label="Copy file path"]';
  const dismiss = 'button[aria-label="Dismiss notification"]';
  cy.get(copy).click();
  cy.get(dismiss).parent().trigger("mouseenter");
  cy.tick(4000);
  cy.get(dismiss).should("be.visible").parent().trigger("mouseleave");
  cy.get(dismiss).focus();
  cy.tick(4000);
  cy.get(dismiss).should("have.focus").blur();
  cy.tick(3499);
  cy.get(dismiss).should("exist");
  cy.tick(1);
  cy.get(dismiss).should("not.exist");
  cy.get(copy).click();
  cy.get(dismiss).click();
  cy.get(dismiss).should("not.exist");
}
