import { mockFiles, visitSession } from "../../../support/files.js";
import {
  session,
  added,
  modified,
  removed,
  renamed,
  contents,
  diff as addedDiff,
} from "../../../fixtures/git/changes.js";
import {
  modifiedDiff,
  deletedDiff,
  emptyDiff,
  missingPatch,
  unavailableDiff,
  gitlab,
  forgejo,
} from "../../../fixtures/git/diff.js";

const actions = 'button[aria-label="More file actions"]';
const table = '[aria-label="Saved file diff"]';
const dirty =
  '[aria-label="Open files"] [aria-selected="true"] [aria-label="Unsaved changes"]';

/**
 * Serve one changed file and restrict the patch request to that PR and path.
 * @param {object} entry - Broker change to display in the workspace.
 * @param {object} response - Saved diff response fixture.
 * @param {object} [pr] - Provider-specific PR details.
 * @returns {void} Registers the file and diff responses before navigation.
 */
function mockDiff(entry, response, pr = session) {
  mockFiles({ pr, entries: [entry] });
  cy.intercept(
    {
      method: "GET",
      pathname: `/api/git/pulls/${pr.number}/diff`,
      query: { path: entry.filename },
    },
    { body: response },
  ).as("diff");
}

/**
 * Wait for the initial source to load before choosing the toolbar action.
 * @param {object} entry - File expected in the active editor.
 * @returns {string} Selector for checking the source again after leaving the diff.
 */
function openSource(entry) {
  visitSession();
  const source = `textarea[aria-label="Source for ${entry.filename}"]`;
  cy.get(source)
    .should("be.visible")
    .and("have.value", contents[entry.filename]);
  return source;
}

/**
 * Display the PR changes for the current file through its toolbar.
 * @returns {void} Checks that the banner explains what the diff includes.
 */
function viewChanges() {
  cy.get(actions).click();
  cy.contains('#file-actions-menu [role="menuitem"]', "View changes").click();
  cy.contains(
    `Saved changes in session #${session.number} · unsaved edits are not included`,
  ).should("be.visible");
}

/**
 * Compare the rendered old and new line columns and exact patch text.
 * @param {string[][]} expected - Rows of old number, new number and line text.
 * @returns {void} Checks all rows in order, including empty line-number cells.
 */
function expectRows(expected) {
  cy.get(table)
    .should("be.visible")
    .children()
    .should(($rows) => {
      const rows = Array.from($rows, (row) =>
        Array.from(row.children, (cell) => cell.textContent),
      );
      expect(rows).to.deep.equal(expected);
    });
}

/**
 * Inspect the actual provider link without navigating to an external service.
 * @param {string} url - Expected PR changes page.
 * @returns {void} Checks the URL and new-tab target, then closes the menu.
 */
function expectProviderLink(url) {
  cy.get(actions).click();
  cy.contains(
    '#file-actions-menu a[role="menuitem"]',
    "View file in repository",
  ).should(($link) => {
    expect($link.attr("href")).to.equal(url);
    expect($link.attr("target")).to.equal("_blank");
  });
  cy.get(actions).click();
}

/**
 * Leave a local edit unsaved and compare only the committed changes.
 * @returns {void} Checks the patch, correct line numbers and intact local buffer on return.
 */
export function inspectModifiedDiff() {
  mockDiff(modified, modifiedDiff);
  const source = openSource(modified);
  const local = "Uncommitted observation";
  cy.get(source).type(`{end}{enter}${local}`);
  cy.get(dirty).should("exist");
  viewChanges();
  cy.wait("@diff")
    .its("request.query")
    .should("deep.equal", { path: modified.filename });
  cy.get(table).should("not.contain.text", local);
  expectRows([
    ["", "", "@@ -1 +1,3 @@"],
    ["1", "", "-Old survey"],
    ["", "1", "+Survey"],
    ["", "2", "+Station A"],
    ["", "3", "+Station B"],
  ]);
  cy.contains("button", "Back to file edit").click();
  cy.get(table).should("not.exist");
  cy.get(source).should(
    "have.value",
    contents[modified.filename] + "\n" + local,
  );
  cy.get(dirty).should("exist");
  cy.contains("button", "Save changes").should("be.enabled");
  // Restore the clean buffer before the browser navigates to the next case.
  cy.get(source).clear();
  cy.get(source).type(contents[modified.filename], { delay: 0 });
  cy.get(dirty).should("not.exist");
}

/**
 * Inspect a newly added file with no corresponding lines at the base.
 * @returns {void} Checks the head revision, all added lines and return to source.
 */
export function inspectAddedDiff() {
  mockDiff(added, addedDiff);
  const source = openSource(added);
  cy.wait("@fileContent")
    .its("request.query.ref")
    .should("eq", session.head_sha);
  viewChanges();
  cy.wait("@diff");
  expectRows([
    ["", "", "@@ -0,0 +1,2 @@"],
    ["", "1", "+# Coast"],
    ["", "2", "+Low tide"],
  ]);
  cy.contains("button", "Back to file edit").click();
  cy.get(source).should("have.prop", "readOnly", false);
}

/**
 * Inspect the base content of a removed file before and after its saved diff.
 * @returns {void} Verifies the base SHA, deleted lines and read-only controls.
 */
export function inspectDeletedDiff() {
  mockDiff(removed, deletedDiff);
  const source = openSource(removed);
  cy.wait("@fileContent")
    .its("request.query.ref")
    .should("eq", session.base_sha);
  cy.contains(
    "This file was deleted in this session. Showing its base version.",
  ).should("be.visible");
  cy.get(source).should("have.prop", "readOnly", true);
  cy.contains("button", "Save changes").should("not.exist");
  expectProviderLink(`${session.html_url}/files`);
  viewChanges();
  cy.wait("@diff");
  expectRows([
    ["", "", "@@ -1,2 +0,0 @@"],
    ["1", "", "-Tide log"],
    ["2", "", "-High tide"],
  ]);
  cy.contains("button", /^\s*Back to file\s*$/).click();
  cy.get(source)
    .should("have.value", contents[removed.filename])
    .and("have.prop", "readOnly", true);
  cy.contains("button", "Save changes").should("not.exist");
}

/**
 * Open a renamed file with no textual changes.
 * @returns {void} Checks the empty-diff message instead of an error or blank table.
 */
export function showEmptyDiff() {
  mockDiff(renamed, emptyDiff);
  openSource(renamed);
  viewChanges();
  cy.wait("@diff");
  cy.contains("No saved changes in this file.").should("be.visible");
  cy.get(table).should("not.exist");
}

/**
 * Handle a successful broker response without a patch property.
 * @returns {void} Checks the empty state and continued access to the source.
 */
export function showMissingPatch() {
  mockDiff(modified, missingPatch);
  const source = openSource(modified);
  viewChanges();
  cy.wait("@diff");
  cy.contains("No saved changes in this file.").should("be.visible");
  cy.get(table).should("not.exist");
  cy.contains("button", "Back to file edit").click();
  cy.get(source).should("have.value", contents[modified.filename]);
}

/**
 * Load a null patch and check the fallback to the configured provider.
 * @param {object} pr - Provider-specific PR fixture.
 * @param {string} url - Expected changed-files destination.
 * @returns {void} Checks the unavailable-patch message and external link.
 */
function expectUnavailableDiff(pr, url) {
  mockDiff(modified, unavailableDiff, pr);
  openSource(modified);
  viewChanges();
  cy.wait("@diff");
  cy.contains("The Git broker did not return a text diff.").should(
    "be.visible",
  );
  cy.get(table).should("not.exist");
  expectProviderLink(url);
}

/**
 * Check the GitHub fallback for unavailable text patches.
 * @returns {void} Verifies the PR files destination.
 */
export function showUnavailableDiff() {
  expectUnavailableDiff(session, `${session.html_url}/files`);
}

/**
 * Hold and fail the first patch request, then recover in the same tab.
 * @returns {void} Checks the retry path and ensures file content is not reloaded.
 */
export function retryFailedDiff() {
  const release = Promise.withResolvers();
  mockDiff(added, addedDiff);
  cy.intercept(
    {
      method: "GET",
      pathname: `/api/git/pulls/${session.number}/diff`,
      query: { path: added.filename },
      times: 1,
    },
    async (req) => {
      await release.promise;
      req.reply({ statusCode: 503, fixture: "git/unavailable.json" });
    },
  ).as("failedDiff");
  openSource(added);
  viewChanges();
  cy.contains('[role="status"]', "Loading changes…").should("be.visible");
  cy.then(() => release.resolve());
  cy.wait("@failedDiff");
  cy.contains('[role="alert"]', "Could not load saved changes.")
    .contains("button", "Retry")
    .click();
  cy.wait("@diff");
  cy.contains("Could not load saved changes.").should("not.exist");
  cy.get(table).should("be.visible").and("contain.text", "+Low tide");
  cy.get("@diff.all").should("have.length", 1);
  cy.get("@fileContent.all").should("have.length", 1);
}

/**
 * Check the GitLab merge request fallback for unavailable text patches.
 * @returns {void} Verifies the merge request diffs destination.
 */
export function linkGitLabDiff() {
  expectUnavailableDiff(gitlab, `${gitlab.html_url}/diffs`);
}

/**
 * Check the Forgejo fallback for unavailable text patches.
 * @returns {void} Verifies the pull request files destination.
 */
export function linkForgejoDiff() {
  expectUnavailableDiff(forgejo, `${forgejo.html_url}/files`);
}
