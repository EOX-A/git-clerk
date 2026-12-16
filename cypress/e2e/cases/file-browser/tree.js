import { mockFiles, visitSession } from "../../../support/files.js";
import {
  added,
  modified,
  renamed,
  session,
  commit,
} from "../../../fixtures/git/changes.js";
import {
  root,
  reports,
  annual,
  data,
  olderReports,
  readme,
  readmeText,
} from "../../../fixtures/git/tree.js";

const panel = "#drawer-files";
const openDot = '[aria-label="Open in tabs"]';
const keys = Cypress.Keyboard.Keys;

/**
 * Match a directory read at one specific commit.
 * @param {string} path - Folder path, empty for the root.
 * @param {string} [ref] - Expected head revision.
 * @returns {object} Cypress route matcher.
 */
function directory(path, ref = session.head_sha) {
  return { method: "GET", pathname: "/api/git/tree", query: { path, ref } };
}

/**
 * Serve the file workspace and its lazy directories before any one-off overrides.
 * @param {boolean} [allowSave] - Provide the editor write and new revision.
 * @returns {void} Registers fixture routes for the tree.
 */
function mockTree(allowSave = false) {
  cy.viewport(1600, 900);
  mockFiles({
    entries: [added, modified, renamed],
    emptyTree: false,
    allowSave,
  });
  cy.intercept(directory(""), { body: root }).as("root");
  cy.intercept(directory("reports"), { body: reports }).as("reports");
  cy.intercept(directory("reports/annual"), { body: annual }).as("annual");
  cy.intercept(directory("data"), { body: data }).as("data");
  if (allowSave) {
    cy.intercept(directory("", commit.commit_sha), { body: root }).as(
      "savedRoot",
    );
    cy.intercept(directory("reports", commit.commit_sha), { body: reports }).as(
      "savedReports",
    );
    cy.intercept(directory("reports/annual", commit.commit_sha), {
      body: annual,
    }).as("savedAnnual");
  }
}

/**
 * Visit the session and switch the drawer from Changes to Files.
 * @returns {void} Opens the tree, including when its root read fails.
 */
function openTree() {
  visitSession();
  cy.get('button[aria-controls="session-file-drawer"]').click();
  cy.get('[role="tab"][aria-controls="drawer-files"]').click();
  cy.get(panel).should("be.visible");
}

/**
 * Find a row by its repository path, including when names repeat.
 * @param {string} path - File or folder path.
 * @returns {Cypress.Chainable} Matching tree button.
 */
function row(path) {
  return cy.get(`${panel} button[title="${path}"]`);
}

/**
 * Advance the session head through the editor while the drawer is open.
 * @returns {void} Waits for the refreshed root and reports directory.
 */
function saveReport() {
  cy.get(`textarea[aria-label="Source for ${added.filename}"]`).type(
    "{end}{enter}High tide",
  );
  cy.contains("button", "Save changes").click();
  cy.wait(["@save", "@changes", "@savedRoot", "@savedReports"]);
  cy.get("@save.all").should("have.length", 1);
}

/**
 * Check provider normalization, ordering, lazy expansion and reuse of loaded children.
 * @returns {void} Verifies that collapsed folders do not trigger extra reads.
 */
export function browseFolders() {
  mockTree();
  openTree();
  cy.get(`${panel} > ul > li > button`).should(($rows) => {
    expect([...$rows].map((button) => button.title)).to.deep.equal([
      "data",
      "reports",
      readme.path,
      modified.filename,
    ]);
  });
  row("reports").should("have.attr", "aria-expanded", "false");
  row(added.filename).should("not.exist");
  cy.get("@reports.all").should("have.length", 0);
  row("reports").click();
  cy.wait("@reports");
  row("reports/annual").should("have.attr", "aria-expanded", "false");
  row(added.filename).should("be.visible");
  row("reports").click();
  row(added.filename).should("not.exist");
  row("reports").click();
  row(added.filename).should("be.visible");
  cy.get("@reports.all").should("have.length", 1);
  cy.get("@annual.all").should("have.length", 0);
  cy.get("@data.all").should("have.length", 0);
}

/**
 * Save with two levels of the tree expanded.
 * @returns {void} Checks that both folders reload at the new SHA without reopening.
 */
export function preserveExpandedFolders() {
  mockTree(true);
  openTree();
  row("reports").click();
  row("reports/annual").click();
  row("reports/annual/summary.md").should("be.visible");
  saveReport();
  cy.wait("@savedAnnual");
  row("reports").should("have.attr", "aria-expanded", "true");
  row("reports/annual").should("have.attr", "aria-expanded", "true");
  row("reports/annual/summary.md").should("be.visible");
  row(added.filename).should("have.attr", "aria-current", "true");
}

/**
 * Fail the initial root request and retry in place.
 * @returns {void} Checks that the alert is replaced by the tree.
 */
export function retryRoot() {
  mockTree();
  cy.intercept(
    { ...directory(""), times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  );
  openTree();
  cy.contains(`${panel} [role="alert"]`, "Could not load branch files.").should(
    "be.visible",
  );
  cy.contains(`${panel} button`, "Retry").click();
  cy.wait("@root");
  row("reports").should("be.visible");
  cy.get(`${panel} [role="alert"]`).should("not.exist");
}

/**
 * Retry a child request while another folder is open.
 * @returns {void} Checks that the retry is local to the failed folder.
 */
export function retryFolder() {
  mockTree();
  cy.intercept(
    { ...directory("reports"), times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  );
  openTree();
  row("data").click();
  row(renamed.filename).should("be.visible");
  row("reports").click();
  const retry = "Could not load folder. Retry";
  cy.contains(`${panel} button`, retry).should("be.visible");
  row(renamed.filename).should("be.visible");
  cy.contains(`${panel} button`, retry).click();
  cy.wait("@reports");
  row(added.filename).should("be.visible");
  cy.contains(panel, retry).should("not.exist");
  row(renamed.filename).should("be.visible");
  cy.get("@root.all").should("have.length", 1);
  cy.get("@data.all").should("have.length", 1);
}

/**
 * Hold an older response until the updated directory is on screen.
 * @returns {void} Checks that the previous revision cannot replace the new rows.
 */
export function ignoreOlderDirectory() {
  mockTree(true);
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  cy.intercept(directory("reports"), async (req) => {
    started.resolve();
    await release.promise;
    req.reply({ body: olderReports });
  }).as("olderReports");
  openTree();
  row("reports").click();
  cy.then(() => started.promise);
  cy.get('[aria-label="Loading folder reports"]').should("be.visible");
  saveReport();
  row(added.filename).should("be.visible");
  cy.then(() => release.resolve());
  cy.wait("@olderReports");
  row("reports/obsolete.md").should("not.exist");
  row(added.filename).should("be.visible");
}

/**
 * Open an unchanged file and switch to a modified PR file.
 * @returns {void} Checks the active row, open tabs and independent Git status badge.
 */
export function openTreeFile() {
  mockTree();
  cy.intercept(
    {
      method: "GET",
      pathname: "/api/git/file",
      query: { path: readme.path, ref: session.head_sha },
    },
    { body: readme },
  ).as("readme");
  openTree();
  row(readme.path).should("not.have.attr", "aria-current");
  row(readme.path).find(openDot).should("not.exist");
  row(readme.path).click();
  cy.wait("@readme");
  cy.get(`textarea[aria-label="Source for ${readme.path}"]`).should(
    "have.value",
    readmeText,
  );
  cy.get('[aria-label="Open files"] [aria-selected="true"]').should(
    "have.attr",
    "title",
    readme.path,
  );
  row(readme.path).should("have.attr", "aria-current", "true");
  row(readme.path).find(openDot).should("exist");
  row(modified.filename).click();
  row(modified.filename).should("have.attr", "aria-current", "true");
  row(modified.filename).find(openDot).should("exist");
  row(readme.path).should("not.have.attr", "aria-current");
  row(readme.path).find(openDot).should("exist");
  cy.get(`button[aria-label="Close ${modified.filename}"]`).click();
  row(modified.filename).find(openDot).should("not.exist");
  row(modified.filename)
    .find('[aria-label="Modified"]')
    .should("have.text", "M");
}

/**
 * Inspect folder actions without initiating a write.
 * @returns {void} Checks that an outside click dismisses the menu.
 */
export function openFolderMenu() {
  mockTree();
  openTree();
  row("reports").rightclick();
  const menu = '[role="menu"][aria-label="Actions for reports"]';
  cy.get(`${menu} [role="menuitem"]`)
    .should("have.length", 1)
    .and("contain.text", "New file");
  cy.get('header[aria-label="Session navigation"] h1').click();
  cy.get(menu).should("not.exist");
  row("reports").should("have.attr", "aria-expanded", "false");
}

/**
 * Exercise both keyboard shortcuts for opening a file's action menu.
 * @returns {void} Checks arrow navigation and focus restoration after Escape.
 */
export function navigateFileMenu() {
  mockTree();
  openTree();
  const menu = '[role="menu"][aria-label="Actions for README.md"]';
  row(readme.path).focus();
  for (const shortcut of [
    { key: "ContextMenu" },
    { key: "F10", shiftKey: true },
  ]) {
    row(readme.path).trigger("keydown", {
      eventConstructor: "KeyboardEvent",
      ...shortcut,
    });
    cy.contains(`${menu} [role="menuitem"]`, "Rename").should("have.focus");
    cy.press(keys.DOWN);
    cy.contains(`${menu} [role="menuitem"]`, "Delete").should("have.focus");
    cy.press(keys.ESC);
    cy.get(menu).should("not.exist");
    row(readme.path).should("have.focus");
  }
}
