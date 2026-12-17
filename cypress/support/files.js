import { mockEmptyTree } from "./sessions.js";
import {
  session,
  files,
  added,
  fileResponse,
  savedChange,
  commit,
} from "../fixtures/git/changes.js";

/**
 * Serve a PR and its file revisions. A successful save moves the head SHA
 * while keeping the file count unchanged, so the drawer must reload its rows.
 * @param {object} [options] - Overrides for this workspace.
 * @param {object} [options.pr] - PR details including the provider and session URL.
 * @param {object[]} [options.entries] - Changes returned by the broker.
 * @param {number} [options.total] - File count reported by the PR.
 * @param {boolean} [options.allowSave] - Enable the single edit fixture.
 * @param {boolean} [options.emptyTree] - Stub an empty tree unless the scenario provides directory fixtures.
 * @returns {void} Registers broker responses before navigation.
 */
export function mockFiles({
  pr = session,
  entries = files,
  total = entries.length,
  allowSave = false,
  emptyTree = true,
} = {}) {
  const pull = `/api/git/pulls/${pr.number}`;
  let saved = false;
  cy.intercept({ method: "GET", pathname: pull }, (req) => {
    req.reply({
      body: {
        ...pr,
        changed_files: total,
        head_sha: saved ? commit.commit_sha : pr.head_sha,
      },
    });
  }).as("details");
  cy.intercept({ method: "GET", pathname: `${pull}/files` }, (req) => {
    const list = saved
      ? entries.map((entry) =>
          entry.filename === savedChange.filename ? savedChange : entry,
        )
      : entries;
    req.reply({ body: { files: list } });
  }).as("changes");
  if (emptyTree) mockEmptyTree();
  for (const entry of entries) {
    cy.intercept(
      {
        method: "GET",
        pathname: "/api/git/file",
        query: { path: entry.filename },
      },
      (req) => {
        const head = saved ? commit.commit_sha : pr.head_sha;
        const revision = entry.status === "removed" ? pr.base_sha : head;
        // Before saving, the editor checks the latest blob on the branch.
        if (allowSave && entry.filename === added.filename) {
          expect(req.query.ref).to.be.oneOf([revision, pr.head_branch]);
        } else {
          expect(req.query.ref).to.equal(revision);
        }
        req.reply({ body: fileResponse(entry.filename, saved) });
      },
    ).as("fileContent");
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
 * @param {number} [number] - Session number to open.
 * @returns {void} Waits for the file panel control to become available.
 */
export function visitSession(number = session.number) {
  cy.visit(`/${number}`);
  cy.wait("@changes");
  cy.get('button[aria-controls="session-file-drawer"]').should("be.enabled");
}
