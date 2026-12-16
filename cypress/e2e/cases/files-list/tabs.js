import { mockConfig } from "../../../support/config.js";
import { mockEmptyTree } from "../../../support/sessions.js";
import {
  contents,
  manyPaths,
  notes,
  other,
  paths,
  product,
  project,
  schemaMap,
  session,
  summary,
  tabWorkspace,
} from "../../../fixtures/git/tabs.js";

const strip = '[role="tablist"][aria-label="Open files"]';
const tabs = `${strip} [role="tab"]`;
const selected = `${tabs}[aria-selected="true"]`;
const toggle = 'button[aria-controls="session-file-drawer"]';
const keys = Cypress.Keyboard.Keys;

/**
 * Serve each PR's files by revision so two sessions can open the same path.
 * @param {object} pr - PR summary to expand into a workspace.
 * @param {string[]} orderedPaths - Changed paths returned by the broker.
 * @returns {object} Test-local responses that can advance on a metadata refresh.
 */
function mockTabSession(pr, orderedPaths) {
  const workspace = tabWorkspace(pr, orderedPaths);
  const pull = `/api/git/pulls/${pr.number}`;
  cy.intercept("GET", pull, (req) => {
    req.reply({ body: workspace.details });
  }).as(`details${pr.number}`);
  cy.intercept("GET", `${pull}/files`, { body: workspace.changes }).as(
    `changes${pr.number}`,
  );
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
    if (req.query.ref !== workspace.details.head_sha) return;
    const blob = workspace.blobs[req.query.path];
    if (blob) req.reply({ body: blob });
  });
  return workspace;
}

/**
 * Open the first workspace after registering all file and tree responses.
 * @param {string[]} [orderedPaths] - Initial changed-file order.
 * @returns {object} Fixture for the current session's refreshes.
 */
function openTabs(orderedPaths = paths) {
  mockEmptyTree();
  const workspace = mockTabSession(session, orderedPaths);
  cy.visit(`/${session.number}`);
  cy.wait(`@changes${session.number}`);
  cy.get(tabs).should("have.length", orderedPaths.length);
  return workspace;
}

/**
 * Check every tab by full path, including ordering, unique selection and tab stops.
 * @param {string[]} expected - Ordered list of paths expected in the strip.
 * @param {string} active - Path that should be selected and keyboard-accessible.
 * @returns {void} Queues a retryable assertion on the rendered buttons.
 */
function expectTabs(expected, active) {
  cy.get(tabs).should(($tabs) => {
    const buttons = Array.from($tabs);
    expect(buttons.map((button) => button.title)).to.deep.equal(expected);
    for (const button of buttons) {
      const current = button.title === active;
      expect(button.getAttribute("aria-selected"), button.title).to.equal(
        String(current),
      );
      expect(button.tabIndex, button.title).to.equal(current ? 0 : -1);
    }
  });
}

/**
 * Move the active tab with a native key and verify focus independently of selection.
 * @param {string} key - Cypress keyboard key.
 * @param {string} path - Expected focused file.
 * @returns {void} Checks the target of the next keystroke.
 */
function pressTabKey(key, path) {
  cy.press(key);
  cy.get(selected).should("have.focus").and("have.attr", "title", path);
}

/**
 * Match two catalogues with one inline schema, separated by an ordinary file.
 * @returns {void} Checks that only the first match moves and each path appears once.
 */
export function promoteSchemaTab() {
  mockConfig({}, schemaMap);
  openTabs();
  expectTabs([project, notes, summary, product], project);
  cy.get(`textarea[aria-label="Source for ${project}"]`).should(
    "have.value",
    contents[project],
  );
  cy.get(toggle).click();
  cy.get("#drawer-changes button[aria-label]").should(($rows) => {
    expect(Array.from($rows, (row) => row.title)).to.deep.equal(paths);
  });
}

/**
 * Edit one catalogue, select the other, then reopen the first through Changes.
 * @returns {void} Verifies different contents, separate dirty state and reuse of the edited tab.
 */
export function distinguishCatalogTabs() {
  openTabs([project, product]);
  const projectEditor = `textarea[aria-label="Source for ${project}"]`;
  const productEditor = `textarea[aria-label="Source for ${product}"]`;
  const edit = '{"name":"Revised project"}';
  cy.get(tabs).each(($tab) => {
    expect($tab.text().trim()).to.equal("catalog.json");
  });
  cy.get(projectEditor).should("have.value", contents[project]);
  cy.get(projectEditor).clear();
  cy.get(projectEditor).type(edit, { parseSpecialCharSequences: false });
  cy.get(`${tabs}[title="${product}"]`).click();
  cy.get(productEditor).should("have.value", contents[product]);
  cy.get(`${selected} [aria-label="Unsaved changes"]`).should("not.exist");
  cy.get(toggle).click();
  cy.get(`#drawer-changes button[title="${project}"]`).click();
  expectTabs([project, product], project);
  cy.get(`${selected} [aria-label="Unsaved changes"]`).should("exist");
  cy.get(projectEditor).should("have.value", edit);
}

/**
 * Exercise bidirectional wraparound as well as the first and last shortcuts.
 * @returns {void} Checks selection, tab order and focus after native key presses.
 */
export function navigateTabs() {
  openTabs();
  cy.get(selected).focus();
  pressTabKey(keys.RIGHT, project);
  pressTabKey(keys.END, product);
  pressTabKey(keys.RIGHT, notes);
  pressTabKey(keys.LEFT, product);
  pressTabKey(keys.LEFT, summary);
  pressTabKey(keys.HOME, notes);
  expectTabs(paths, notes);
}

/**
 * Select a path outside the visible strip via the drawer so Cypress never scrolls
 * the tab into view on the application's behalf.
 * @param {string} path - Changed path to reveal.
 * @returns {void} Checks that the entire selected button is inside the strip.
 */
function revealFromDrawer(path) {
  cy.get(`#drawer-changes button[title="${path}"]`).click();
  cy.get(strip).should(($strip) => {
    const tab = $strip[0].querySelector('[role="tab"][aria-selected="true"]');
    expect(tab.title).to.equal(path);
    const viewport = $strip[0].getBoundingClientRect();
    const bounds = tab.getBoundingClientRect();
    expect(bounds.left).to.be.at.least(viewport.left - 1);
    expect(bounds.right).to.be.at.most(viewport.right + 1);
  });
}

/**
 * Force horizontal overflow and select opposite ends of the list from Changes.
 * @returns {void} Verifies actual scrolling in both directions.
 */
export function revealActiveTab() {
  openTabs(manyPaths);
  cy.get(toggle).click();
  cy.get(strip).should(($strip) => {
    expect($strip[0].scrollWidth).to.be.greaterThan($strip[0].clientWidth);
    expect($strip[0].scrollLeft).to.equal(0);
  });
  revealFromDrawer(manyPaths.at(-1));
  cy.get(strip).its("0.scrollLeft").should("be.greaterThan", 0);
  revealFromDrawer(manyPaths[0]);
  cy.get(strip).its("0.scrollLeft").should("eq", 0);
}

/**
 * Delete a middle tab and then the last tab in the strip.
 * @returns {void} Checks keyboard focus moves right when possible and otherwise left.
 */
export function deleteFocusedTab() {
  openTabs();
  cy.get(selected).focus();
  pressTabKey(keys.RIGHT, project);
  pressTabKey(keys.DELETE, summary);
  expectTabs([notes, summary, product], summary);
  pressTabKey(keys.END, product);
  pressTabKey(keys.DELETE, summary);
  expectTabs([notes, summary], summary);
}

/**
 * Close inactive and selected tabs using their individual close buttons.
 * @returns {void} Checks that closing a neighbour does not change the active document.
 */
export function closeFileTabs() {
  openTabs();
  cy.get(`${tabs}[title="${project}"]`).click();
  cy.get(`button[aria-label="Close ${notes}"]`).click();
  expectTabs([project, summary, product], project);
  cy.get(selected).should("have.focus");
  cy.get(`button[aria-label="Close ${project}"]`).click();
  expectTabs([summary, product], summary);
  cy.get(`textarea[aria-label="Source for ${summary}"]`).should("be.visible");
}

/**
 * Delete the only tab and inspect the fallback focus and empty-state guidance.
 * @returns {void} Verifies that the drawer can restore the file.
 */
export function closeFinalTab() {
  openTabs([notes]);
  cy.get(selected).focus();
  cy.press(keys.DELETE);
  cy.get(tabs).should("not.exist");
  cy.get(toggle).should("have.focus").and("have.attr", "aria-expanded", "true");
  cy.get("#drawer-changes").should("be.visible");
  cy.contains("Open a file to view it").should("be.visible");
  cy.contains("Pick a changed file from the Changes list.").should(
    "be.visible",
  );
  cy.get(`#drawer-changes button[title="${notes}"]`).click();
  expectTabs([notes], notes);
}

/**
 * Leave two PRs with distinct selections and a different set of open files.
 * @returns {void} Checks that each PR restores its own tabs on return.
 */
export function restoreSessionTabs() {
  mockTabSession(other, [summary, notes]);
  openTabs();
  cy.get(`${tabs}[title="${project}"]`).click();
  cy.get(`button[aria-label="Close ${summary}"]`).click();
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.wait(`@changes${other.number}`);
  expectTabs([summary, notes], summary);
  cy.get(`${tabs}[title="${notes}"]`).click();
  cy.contains('[aria-label="Session list"] button', session.title).click();
  cy.wait(`@changes${session.number}`);
  expectTabs([notes, project, product], project);
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.wait(`@changes${other.number}`);
  expectTabs([summary, notes], notes);
  cy.get(`textarea[aria-label="Source for ${notes}"]`).should(
    "have.value",
    `Session ${other.number} - ${notes}`,
  );
}

/**
 * Advance the head SHA and confirm that reloading the complete change list
 * preserves the user's selection and leaves manually closed paths closed.
 * @returns {void} Verifies new PR metadata, refreshed files and the cached tab order.
 */
export function preserveRefreshedTabs() {
  cy.clock(Date.now(), ["setInterval", "clearInterval"]);
  const workspace = openTabs();
  cy.get(`${tabs}[title="${summary}"]`).click();
  const editor = `textarea[aria-label="Source for ${summary}"]`;
  cy.get(editor).should("be.visible");
  cy.get(`button[aria-label="Close ${project}"]`).click();
  expectTabs([notes, summary, product], summary);
  cy.then(() => {
    workspace.details = {
      ...workspace.details,
      title: "Updated observations",
      head_sha: "revision-45-next",
    };
  });
  cy.tick(30000);
  cy.wait(`@changes${session.number}`);
  cy.get('header[aria-label="Session navigation"] h1').should(
    "contain.text",
    "Updated observations",
  );
  expectTabs([notes, summary, product], summary);
  cy.get(editor).should("have.value", `Session ${session.number} - ${summary}`);
  cy.get(toggle).click();
  cy.get(`#drawer-changes button[title="${project}"]`).should(
    "have.attr",
    "aria-label",
    `${project}, Added`,
  );
}
