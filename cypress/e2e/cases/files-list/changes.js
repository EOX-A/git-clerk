import { mockEmptyTree } from "../../../support/sessions.js";
import {
  session,
  files,
  added,
  modified,
  renamed,
  removed,
  contents,
  fileResponse,
  diff,
  savedChange,
  savedText,
  commit,
} from "../../../fixtures/git/changes.js";

const pull = `/api/git/pulls/${session.number}`;
const toggle = 'button[aria-controls="session-file-drawer"]';
const changesTab = '[role="tab"][aria-controls="drawer-changes"]';
const panel = "#drawer-changes";
const rows = `${panel} button[aria-label]`;
const tabs = '[aria-label="Open files"] [role="tab"]';
const loadError = "Could not load changed files.";

/**
 * Serve a PR and its file revisions. A successful save moves the head SHA
 * while keeping the file count unchanged, so the drawer must reload its rows.
 * @param {object} [options] - Overrides for this workspace.
 * @param {object[]} [options.entries] - Changes returned by the broker.
 * @param {number} [options.total] - File count reported by the PR.
 * @param {boolean} [options.allowSave] - Enable the single edit fixture.
 * @returns {void} Registers broker responses before navigation.
 */
function mockFiles({
  entries = files,
  total = entries.length,
  allowSave = false,
} = {}) {
  let saved = false;
  cy.intercept("GET", pull, (req) => {
    req.reply({
      body: {
        ...session,
        changed_files: total,
        head_sha: saved ? commit.commit_sha : session.head_sha,
      },
    });
  }).as("details");
  cy.intercept("GET", `${pull}/files`, (req) => {
    const list = saved
      ? entries.map((entry) =>
          entry.filename === savedChange.filename ? savedChange : entry,
        )
      : entries;
    req.reply({ body: { files: list } });
  }).as("changes");
  mockEmptyTree();
  for (const entry of entries) {
    cy.intercept(
      {
        method: "GET",
        pathname: "/api/git/file",
        query: { path: entry.filename },
      },
      (req) => {
        const head = saved ? commit.commit_sha : session.head_sha;
        const revision = entry.status === "removed" ? session.base_sha : head;
        // Before saving, the editor checks the latest blob on the branch.
        if (allowSave && entry.filename === added.filename) {
          expect(req.query.ref).to.be.oneOf([revision, session.head_branch]);
        } else {
          expect(req.query.ref).to.equal(revision);
        }
        req.reply({ body: fileResponse(entry.filename, saved) });
      },
    );
  }
  if (allowSave) {
    cy.intercept("POST", "/api/git/publish", (req) => {
      saved = true;
      req.reply({ body: commit });
    }).as("save");
  }
}

/**
 * Visit the numbered workspace and wait for its first successful list read.
 * @returns {void} Waits for the file panel control to become available.
 */
function visitSession() {
  cy.visit(`/${session.number}`);
  cy.wait("@changes");
  cy.get(toggle).should("be.enabled");
}

/**
 * Check the counts exposed on both the toolbar and the Changes tab.
 * @param {number} total - Expected changed-file count from the PR.
 * @returns {void} Verifies the selected drawer and total.
 */
function expectChangesPanel(total) {
  cy.get(toggle).should(
    "have.attr",
    "aria-label",
    `Hide files panel (${total} changes)`,
  );
  cy.get(changesTab).should("have.attr", "aria-selected", "true");
  cy.get(`${changesTab} span`).should("have.text", String(total));
  cy.get(panel).should("be.visible");
}

/**
 * Check a single change's full path, visible name, parent directory and line counts.
 * @param {object} entry - Changed-file fixture.
 * @param {string} label - User-facing change status.
 * @returns {void} Checks the row and the previous path for a rename.
 */
function expectChange(entry, label) {
  const { filename, previous_filename, additions, deletions } = entry;
  const title = previous_filename
    ? `${previous_filename} → ${filename}`
    : filename;
  const start = filename.lastIndexOf("/") + 1;
  cy.get(`${rows}[aria-label^="${filename}, ${label}"]`).should(
    "have.attr",
    "title",
    title,
  );
  cy.get(`${rows}[title="${title}"]`).within(() => {
    cy.contains("span", filename.slice(start)).should("be.visible");
    if (start)
      cy.contains("span", filename.slice(0, start)).should("be.visible");
    cy.contains("span", label).should("be.visible");
    cy.contains("span", `+${additions}`)
      .should("be.visible")
      .and("have.text", `+${additions}`);
    cy.contains("span", `−${deletions}`)
      .should("be.visible")
      .and("have.text", `−${deletions}`);
  });
}

/**
 * Verify the changed-file list for a mixed PR with all four path statuses.
 * @returns {void} Checks complete results and distinguishes old and new rename paths.
 */
export function showChangedFiles() {
  mockFiles();
  visitSession();
  cy.get(toggle).click();
  expectChangesPanel(files.length);
  cy.get(rows).should("have.length", files.length);
  cy.get(`${panel} [role="status"]`).should("not.exist");
  expectChange(added, "Added");
  expectChange(modified, "Modified");
  expectChange(renamed, "Renamed");
  expectChange(removed, "Deleted");
}

/**
 * Open a draft with no changed files and switch from Files to Changes.
 * @returns {void} Verifies the automatically opened drawer and empty list message.
 */
export function showEmptyChanges() {
  mockFiles({ entries: [] });
  visitSession();
  cy.get(toggle).should("have.attr", "aria-expanded", "true");
  cy.get('[role="tab"][aria-controls="drawer-files"]').should(
    "have.attr",
    "aria-selected",
    "true",
  );
  cy.get("#drawer-files").should("be.visible");
  cy.get(tabs).should("not.exist");
  cy.get(changesTab).click();
  expectChangesPanel(0);
  cy.contains(panel, "No files have changed yet.").should("be.visible");
  cy.get(`${panel} [role="status"]`).should("not.exist");
}

/**
 * Return two paths for a four-file PR and open Changes from the chat welcome card.
 * @returns {void} Checks that the full count and incomplete-list warning remain visible.
 */
export function showPartialChanges() {
  mockFiles({ entries: [added, modified], total: session.changed_files });
  visitSession();
  cy.contains("button", "View PR changes").click();
  expectChangesPanel(session.changed_files);
  cy.get(rows).should("have.length", 2);
  cy.get(`${panel} [role="status"]`)
    .should("be.visible")
    .and("contain.text", "Showing 2 of 4 changed files.");
  expectChange(modified, "Modified");
}

/**
 * Fail the first list request, optionally holding it open to inspect loading.
 * @param {Promise<void>} [ready] - Release the delayed failure when resolved.
 * @returns {void} Opens the numbered session with a recoverable list failure.
 */
function visitFailedList(ready) {
  mockFiles();
  cy.intercept(
    { method: "GET", pathname: `${pull}/files`, times: 1 },
    async (req) => {
      await ready;
      req.reply({ statusCode: 503, fixture: "git/unavailable.json" });
    },
  ).as("failedList");
  cy.visit(`/${session.number}`);
}

/**
 * Retry from the inline error while the drawer stays closed.
 * @returns {void} Checks that only the failed file list is retried.
 */
export function retryChangesInline() {
  visitFailedList();
  cy.wait("@failedList");
  cy.get(toggle).should("have.attr", "aria-expanded", "false");
  // The closed drawer retains a hidden copy of the same alert.
  cy.contains('[role="alert"]:visible', loadError)
    .contains("button", "Retry")
    .click();
  cy.wait("@changes");
  cy.contains('[role="alert"]', loadError).should("not.exist");
  cy.get(toggle).click();
  cy.get(rows).should("have.length", files.length);
  cy.get("@changes.all").should("have.length", 1);
  cy.get("@details.all").should("have.length", 1);
}

/**
 * Hold the initial request until the drawer is open, then return a broker error.
 * @returns {void} Checks the loading state and recovery via the drawer's Retry action.
 */
export function retryChangesInDrawer() {
  const release = Promise.withResolvers();
  visitFailedList(release.promise);
  cy.get(toggle).click();
  cy.get(`${panel} [aria-label="Loading changes"]`).should("be.visible");
  cy.then(() => release.resolve());
  cy.wait("@failedList");
  cy.get(`${panel} [role="alert"]`).should("contain.text", loadError);
  cy.contains(`${panel} button`, "Retry").click();
  cy.wait("@changes");
  cy.get(`${panel} [role="alert"]`).should("not.exist");
  cy.get(rows).should("have.length", files.length);
  cy.get("@changes.all").should("have.length", 1);
  cy.get("@details.all").should("have.length", 1);
}

/**
 * Save a new line on the active branch and check the refreshed PR statistics.
 * @returns {void} Checks the exact write and the updated drawer without a page reload.
 */
export function refreshChangesAfterSave() {
  mockFiles({ allowSave: true });
  visitSession();
  cy.get(toggle).click();
  expectChange(added, "Added");
  cy.get(toggle).click();
  cy.get(`textarea[aria-label="Source for ${added.filename}"]`).type(
    "{end}{enter}High tide",
  );
  cy.contains("button", "Save changes").click();
  cy.wait("@save")
    .its("request.body")
    .should((body) => {
      expect(body.target_branch).to.equal(session.head_branch);
      expect(body.files).to.deep.equal({ [added.filename]: savedText });
    });
  cy.wait("@changes");
  cy.get(toggle).click();
  expectChangesPanel(files.length);
  expectChange(savedChange, "Added");
  cy.get(rows).should("have.length", files.length);
  cy.get("@save.all").should("have.length", 1);
  cy.get("@changes.all").should("have.length", 2);
}

/**
 * Select a changed path after closing its initial tab.
 * @returns {void} Checks that the row opens the source file and becomes active.
 */
export function openChangedFile() {
  mockFiles();
  visitSession();
  cy.get(`button[aria-label="Close ${modified.filename}"]`).click();
  cy.get(toggle).click();
  const row = `${rows}[title="${modified.filename}"]`;
  cy.get(row).should(
    "have.attr",
    "aria-label",
    `${modified.filename}, Modified`,
  );
  cy.get(row).click();
  cy.get(row).should("have.attr", "aria-current", "true");
  cy.get(`${row} [title="Open in tabs"]`).should("exist");
  cy.get(`${tabs}[title="${modified.filename}"]`)
    .should("have.length", 1)
    .and("have.attr", "aria-selected", "true");
  cy.get(`textarea[aria-label="Source for ${modified.filename}"]`).should(
    "have.value",
    contents[modified.filename],
  );
}

/**
 * Select the same path in Changes while its committed diff is displayed.
 * @returns {void} Checks that the editor replaces the diff in the existing tab.
 */
export function leaveDiffFromChanges() {
  mockFiles();
  cy.intercept(
    {
      method: "GET",
      pathname: `${pull}/diff`,
      query: { path: added.filename },
    },
    { body: diff },
  ).as("diff");
  visitSession();
  const editor = `textarea[aria-label="Source for ${added.filename}"]`;
  cy.get(editor).should("be.visible");
  cy.get('button[aria-label="More file actions"]').click();
  cy.contains('[role="menuitem"]', "View changes").click();
  cy.wait("@diff");
  cy.get('[aria-label="Saved file diff"]').should("be.visible");
  cy.get(toggle).click();
  cy.get(`${rows}[title="${added.filename}"]`).click();
  cy.get('[aria-label="Saved file diff"]').should("not.exist");
  cy.get(editor)
    .should("be.visible")
    .and("have.value", contents[added.filename]);
  cy.get(`${tabs}[title="${added.filename}"]`)
    .should("have.length", 1)
    .and("have.attr", "aria-selected", "true");
}
