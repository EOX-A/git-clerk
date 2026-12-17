import { mockConfig } from "../../../support/config.js";
import { mockFiles, visitSession } from "../../../support/files.js";
import { mockOperations } from "../../../support/operations.js";
import { openTree } from "../../../support/tree.js";
import { mockChat } from "../../../support/chat.js";
import { attach } from "../../../support/media.js";
import { source } from "../../../support/editor.js";
import { send, composer } from "../../../support/publishing.js";
import { session, added, contents } from "../../../fixtures/git/changes.js";
import { other } from "../../../fixtures/git/tabs.js";
import { original } from "../../../fixtures/git/operations.js";
import { photo } from "../../../fixtures/git/uploads.js";
import clarification from "../../../fixtures/chat/clarification.json";

const panel = '[aria-label="Session chat"]';
const log = '[aria-label="Session conversation"]';
const sidebar = '[aria-label="Sidebar width"]';
const fresh = 'button[aria-label="New session"]';
const workspace = '[aria-label="Workspace view"] button';
const drawer = "#session-file-drawer";
const keys = Cypress.Keyboard.Keys;

/** Navigates directly, back, forward and home and redirects unknown routes. */
export function sessionRoutes() {
  mockFiles({ entries: [] });
  mockFiles({ pr: other, entries: [] });
  visitSession();
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.location("pathname").should("eq", `/${other.number}`);
  cy.go("back");
  cy.contains("header h1", session.title).should("be.visible");
  cy.go("forward");
  cy.contains("header h1", other.title).should("be.visible");
  cy.get(fresh).click();
  cy.location("pathname").should("eq", "/");
  cy.visit("/bad-route");
  cy.location("pathname").should("eq", "/");
  cy.get(composer).should("be.visible");
}

/** Keeps session links and New session within the configured base path. */
export function basePath() {
  mockConfig({}, undefined, { basePath: "/clerk/" });
  mockFiles({ entries: [] });
  cy.visit(`/clerk/${session.number}`);
  cy.contains("header h1", session.title).should("be.visible");
  cy.get(fresh).click();
  cy.location("pathname").should("eq", "/clerk/");
  cy.contains('[aria-label="Session list"] button', session.title).click();
  cy.location("pathname").should("eq", `/clerk/${session.number}`);
}

/** Dispatch a mouse pointer sequence directly to its capture target. */
function drag(selector, x, y = 0) {
  cy.get(selector)
    .should("be.visible")
    .then(([el]) => {
      const win = el.ownerDocument.defaultView;
      const start = el.getBoundingClientRect();
      for (const type of ["pointerdown", "pointermove", "pointerup"]) {
        const moving = type !== "pointerdown";
        el.dispatchEvent(
          new win.PointerEvent(type, {
            pointerId: 1,
            pointerType: "mouse",
            button: 0,
            buttons: type === "pointerup" ? 0 : 1,
            bubbles: true,
            cancelable: true,
            clientX: start.left + (moving ? x : 0),
            clientY: start.top + (moving ? y : 0),
          }),
        );
      }
    });
}

/** Resizes and resets the sidebar, preserving the selected width across navigation. */
export function resizeSidebar() {
  mockFiles({ entries: [] });
  visitSession();
  const width = (value) => {
    cy.get(sidebar).should("have.attr", "aria-valuenow", String(value));
    cy.get("#global-navigation").should("have.css", "width", value + "px");
  };
  width(280);
  drag(sidebar, 300);
  width(360);
  drag(sidebar, -400);
  width(240);
  cy.get(sidebar).focus();
  cy.press(keys.RIGHT);
  width(248);
  cy.get('button[aria-label="Collapse sidebar"]').click();
  cy.get(sidebar).should("not.exist");
  cy.get('button[aria-label="Expand sidebar"]').click();
  cy.get(fresh).click();
  width(248);
  cy.get(sidebar).focus();
  cy.press(keys.END);
  width(360);
  cy.press(keys.HOME);
  width(240);
  cy.press(keys.ENTER);
  width(280);
}

/** Preserves the draft, attachment and reading position through chat layout changes. */
export function chatLayout() {
  mockConfig({ features: { attachments: true } });
  mockFiles({ entries: [] });
  mockChat({ ...clarification, message: clarification.message.repeat(80) });
  visitSession();
  send();
  cy.get(log).should(([el]) => expect(el.scrollHeight).to.be.greaterThan(1000));
  cy.get(composer).type("Unsent observations");
  attach(photo);
  cy.get(log).scrollTo(0, 96);
  cy.get(log).trigger("scroll");
  cy.get('button[aria-label="Minimize chat"]').click();
  cy.get('button[aria-label="Expand chat"]').click();
  cy.get(log).should("have.prop", "scrollTop", 96);
  cy.get('button[aria-label="Dock chat to the left"]').click();
  cy.get('[aria-label="Chat width"]').should("be.visible");
  cy.get('button[aria-label="Float chat over the visualizer"]').click();
  cy.get(panel).should("have.css", "position", "absolute");
  cy.get(composer).should("have.value", "Unsent observations");
  cy.get(`button[aria-label="Remove ${photo.name}"]`).should("be.visible");
  cy.get(log).should("have.prop", "scrollTop", 96);
}

/** Moves and resizes floating chat within the available workspace. */
export function dragChat() {
  mockFiles({ entries: [] });
  visitSession();
  drag('[title="Drag to move"]', -2000, -2000);
  cy.get(panel).should(([el]) => {
    expect(el.offsetLeft).to.equal(8);
    expect(el.offsetTop).to.equal(8);
  });
  drag(`${panel} .cursor-nwse-resize.bottom-0`, 2000, 2000);
  cy.get(panel).should(([el]) => {
    expect(el.offsetWidth).to.equal(el.parentElement.clientWidth - 16);
    expect(el.offsetHeight).to.equal(el.parentElement.clientHeight - 16);
  });
  cy.viewport(1024, 650);
  cy.get(panel).should(([el]) => {
    const rect = el.getBoundingClientRect();
    expect(rect.right).to.be.at.most(1024);
    expect(rect.bottom).to.be.at.most(650);
  });
}

/** Opens mobile changes, preserves edits and ignores save shortcuts from hidden files. */
export function mobileChanges() {
  cy.viewport(619, 820);
  mockFiles({ entries: [added] });
  visitSession();
  cy.contains("button", "View PR changes").click();
  cy.get(drawer).should("be.visible").and("have.css", "position", "absolute");
  cy.get('[aria-controls="drawer-changes"]').should(
    "have.attr",
    "aria-selected",
    "true",
  );
  cy.get('button[aria-label="Close files panel"]').click();
  const file = { path: added.filename };
  source(file).type("{moveToEnd}!");
  cy.contains(workspace, "Chat").click();
  source(file).should("not.be.visible");
  cy.get(composer).focus();
  cy.get(composer).trigger("keydown", { key: "s", ctrlKey: true });
  cy.contains(workspace, "Files").click();
  source(file).should("have.value", contents[file.path] + "!");
  cy.contains("button", "Save changes").should("be.enabled");
  cy.viewport(1366, 850);
  cy.get(panel).should("be.visible");
  source(file).should("be.visible");
  cy.get('button[aria-controls="session-file-drawer"]').click();
  cy.get(drawer)
    .should("be.visible")
    .and("not.have.css", "position", "absolute");
  cy.get('button[aria-label="Undo edit"]').click();
  source(file).should("have.value", contents[file.path]);
}

/** Opens the mobile sidebar and restores desktop navigation after resizing. */
export function mobileSidebar() {
  cy.viewport(500, 820);
  cy.visit("/");
  const trigger = 'button[aria-label="Open sidebar"]';
  cy.get(trigger).click();
  cy.get("#global-navigation[role=dialog]")
    .should("be.visible")
    .and("have.attr", "aria-modal", "true");
  cy.get("#workspace").closest("[inert]").should("exist");
  cy.press(keys.ESC);
  cy.get(trigger)
    .should("have.focus")
    .and("have.attr", "aria-expanded", "false");
  cy.viewport(1200, 820);
  cy.get(sidebar).should("be.visible");
  cy.get("#global-navigation").should("not.have.attr", "aria-modal");
}

/** Leaves native undo available to file name inputs and open dialogs. */
export function nativeUndo() {
  mockOperations();
  openTree();
  cy.get('button[aria-label="New file in repository root"]').click();
  const name = 'input[aria-label="New file name"]';
  cy.get(name).type("notes.md");
  const check = (selector) =>
    cy.get(selector).then(([el]) => {
      const win = el.ownerDocument.defaultView;
      const event = new win.KeyboardEvent("keydown", {
        key: "z",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
      });
      el.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
    });
  check(name);
  cy.get(name).type("{esc}");
  source(original).type("{moveToEnd}!");
  cy.get(`button[aria-label="Close ${original.path}"]`).click();
  check("dialog[open] button:focus");
  cy.contains("dialog button", "Cancel").click();
  source(original).should("have.value", contents[original.path] + "!");
  cy.get('button[aria-label="Undo edit"]').click();
}
