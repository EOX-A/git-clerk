import { mockEmptyTree } from "../../../support/sessions.js";
import repository from "../../../fixtures/git/repository.json";
import {
  draft,
  collaboratorDraft,
  closed,
  published,
  file,
  changes,
  savedFile,
  savedCommit,
} from "../../../fixtures/git/review.js";

const header = 'header[aria-label="Session navigation"]';
const review = `${header} button[aria-label="Submit for review"]`;
const dialog = 'dialog[role="alertdialog"][open]';
const confirm = `${dialog} button[type="submit"]`;
const source = `textarea[aria-label="Source for ${file.path}"]`;
const composer = 'textarea[aria-label="Describe a change"]';

/**
 * Open a PR with fixture-backed file reads, description changes and review submission.
 * Keep the detail response local so each confirmation sees the latest broker state.
 * @param {object} [session] - PR fixture or a variant with different status or permissions.
 * @returns {Function} Apply a change to subsequent PR reads without changing the UI.
 */
function openReview(session = draft) {
  const path = `/api/git/pulls/${session.number}`;
  let details = session;
  let content = file;
  cy.intercept("GET", path, (req) => req.reply({ body: details })).as(
    "details",
  );
  cy.intercept(
    "GET",
    `${path}/files`,
    session.changed_files
      ? { body: changes }
      : { fixture: "git/files-empty.json" },
  );
  mockEmptyTree();
  cy.intercept(
    { method: "GET", pathname: "/api/git/file", query: { path: file.path } },
    (req) => {
      expect(req.query.ref).to.be.oneOf([
        details.head_sha,
        details.head_branch,
      ]);
      req.reply({ body: content });
    },
  );
  if (session.number === savedCommit.pr_number) {
    cy.intercept("POST", "/api/git/publish", (req) => {
      details = { ...details, head_sha: savedCommit.commit_sha };
      content = savedFile;
      req.reply({ body: savedCommit });
    }).as("saveEdit");
  }
  cy.intercept("PATCH", path, (req) => {
    details = { ...details, body: req.body.body };
    req.reply({ body: details });
  }).as("description");
  cy.intercept("POST", `${path}/submit`, (req) => {
    details = { ...details, draft: false };
    req.reply({ body: details });
  }).as("submit");

  cy.visit(`/${session.number}`);
  cy.wait("@details");
  cy.get(`${header} h1`).should("contain.text", session.title);
  return (updates) => {
    details = { ...details, ...updates };
  };
}

/**
 * Check both possible writes when review is unavailable or aborted.
 * @returns {void} Asserts that neither the description nor draft status changed.
 */
function expectNoReviewWrites() {
  cy.get("@description.all").should("have.length", 0);
  cy.get("@submit.all").should("have.length", 0);
}

/**
 * Confirm that the selected file can be inspected and neither editing surface can write.
 * @param {object} session - PR fixture to visit.
 * @param {string} reason - Expected explanation in the chat panel.
 * @returns {void} Checks the source, save controls and chat banner after loading.
 */
function expectReadOnly(session, reason) {
  openReview(session);
  cy.get(source).should("be.visible").and("have.prop", "readOnly", true);
  cy.contains("span", "Read-only ·").should("be.visible");
  cy.contains("button", "Save changes").should("not.exist");
  cy.contains(`Session #${session.number} is ${reason}.`).should("be.visible");
  cy.get(composer).should("not.exist");
  expectNoReviewWrites();
}

/**
 * Check owner-only actions in the top bar and sidebar menus.
 * @param {string} trigger - Selector for the menu button.
 * @returns {void} Checks both actions and closes the menu.
 */
function expectRestrictedMenu(trigger) {
  cy.get(trigger).click();
  cy.contains('[role="menuitem"]', "Rename session").should("be.disabled");
  cy.contains('[role="menuitem"]', "Delete session").should("be.disabled");
  cy.get(trigger).click();
  cy.get('[role="menu"][aria-label="Session options"]').should("not.exist");
}

/**
 * Save a source edit as Alice on Bob's PR, with the commit handled by a fixture.
 * @returns {void} Checks that edit access does not grant owner actions.
 */
export function editAsCollaborator() {
  openReview(collaboratorDraft);
  cy.contains(`${header} span`, "@bob").should("be.visible");
  cy.get(composer).type("Summarize this survey");
  cy.get('button[aria-label="Send (Enter)"]').should("be.enabled");
  cy.get(composer).clear();
  cy.get(source).type("Survey");
  cy.contains("button", "Save changes").click();
  cy.wait("@saveEdit")
    .its("request.body")
    .should((body) => {
      expect(body.target_branch).to.equal(collaboratorDraft.head_branch);
      expect(body.files).to.deep.equal({ [file.path]: "Survey" });
    });
  cy.get(
    `button[title="Saved to session #${collaboratorDraft.number}"]`,
  ).should("be.visible");
  cy.get(source).should("have.value", "Survey");
  cy.get(review)
    .should("be.disabled")
    .and("have.attr", "title", "This account cannot submit this session");
  expectRestrictedMenu(`${header} button[aria-label="Session options"]`);
  const filters = 'button[aria-label="Filter and sort sessions"]';
  cy.get(filters).click();
  cy.contains("#session-filter-panel label", "All sessions").click();
  cy.get(filters).click();
  expectRestrictedMenu(
    `button[aria-label="More options for ${collaboratorDraft.title}"]`,
  );
  cy.get("@saveEdit.all").should("have.length", 1);
  expectNoReviewWrites();
}

/**
 * Inspect a closed, unmerged session.
 * @returns {void} Checks file and chat restrictions.
 */
export function inspectClosedSession() {
  expectReadOnly(closed, "closed");
}

/**
 * Inspect a session that was already merged.
 * @returns {void} Checks file and chat restrictions.
 */
export function inspectPublishedSession() {
  expectReadOnly(published, "merged");
}

/**
 * Open an ordinary PR outside the session branch namespace.
 * @returns {void} Checks that push access alone cannot enable editing.
 */
export function inspectNonSessionBranch() {
  expectReadOnly(
    { ...draft, head_branch: "feature/survey" },
    "read-only for this account",
  );
}

/**
 * Remove repository push access while retaining branch ownership.
 * @returns {void} Checks the read-only workspace and repository notice.
 */
export function inspectWithoutPush() {
  cy.intercept(
    { method: "GET", pathname: "/api/git/repo" },
    {
      body: { ...repository, permissions: { push: false } },
    },
  );
  expectReadOnly(draft, "read-only");
  cy.contains(
    "This repository is read-only for your current Git broker credentials.",
  ).should("be.visible");
}

/**
 * Open the review dialog for an eligible draft.
 * @returns {void} Verifies that the dialog identifies the expected session.
 */
function openConfirmation() {
  cy.get(review).should("be.enabled").click();
  cy.get(dialog).should(
    "contain.text",
    `Move draft session #${draft.number} into review?`,
  );
}

/**
 * Submit the open dialog and verify the saved status and description requests.
 * @param {string} [description] - Expected text before attribution, omitted to preserve the existing body.
 * @returns {void} Checks a single submission and the refreshed heading and sidebar.
 */
function confirmReview(description) {
  cy.get(confirm).click();
  cy.wait("@submit").then(({ request }) => {
    if (description) {
      const body = `${description}\n\n---\n*Created on behalf of Alice (alice)*`;
      expect(request.body).to.deep.equal({ body });
      cy.get("@description.all").should("have.length", 1);
      cy.get("@description").its("request.body").should("deep.equal", { body });
    } else {
      expect(request.body).to.deep.equal({});
      cy.get("@description.all").should("have.length", 0);
    }
  });
  cy.get(dialog).should("not.exist");
  cy.contains(`${header} span`, "Under review").should("be.visible");
  cy.get('[aria-label="Session list"] button[aria-current="page"]').should(
    "have.attr",
    "aria-label",
    `${draft.title}, Session #${draft.number}, @alice, Under review`,
  );
  cy.get(review).should("not.exist");
  cy.get("@submit.all").should("have.length", 1);
}

/**
 * Replace an existing PR description with a trimmed custom message.
 * @returns {void} Verifies the attributed body and review state.
 */
export function submitCustomMessage() {
  openReview();
  openConfirmation();
  const message = "Please check the observation dates.";
  cy.get(`${dialog} textarea`).type(`  ${message}  `);
  confirmReview(message);
}

/**
 * Leave the optional message blank on a PR with a description.
 * @returns {void} Checks submission without a description write.
 */
export function submitExistingDescription() {
  openReview();
  openConfirmation();
  confirmReview();
}

/**
 * Submit a draft with neither a saved description nor a review message.
 * @returns {void} Checks the generated summary and author attribution.
 */
export function submitMissingDescription() {
  openReview({ ...draft, body: null });
  openConfirmation();
  confirmReview(
    `## Summary\n\nSession **${draft.title}** submitted for review in Git Clerk.\n\n## Notes\n\n- Review the proposed changes before merging.`,
  );
}

/**
 * Open an owned draft with passing checks and no changes.
 * @returns {void} Confirms that no review control is offered.
 */
export function blockEmptyReview() {
  openReview({ ...draft, changed_files: 0 });
  cy.contains(`${header} span`, "Drafts").should("be.visible");
  cy.get(review).should("not.exist");
  expectNoReviewWrites();
}

/**
 * Dirty the source and restore the saved content through Undo.
 * @returns {void} Checks that submission availability follows local changes.
 */
export function blockUnsavedReview() {
  openReview();
  cy.get(review).should("be.enabled");
  cy.get(source).type("x");
  cy.get(review)
    .should("be.disabled")
    .and(
      "have.attr",
      "title",
      "Save your file changes before submitting for review",
    );
  cy.get('button[aria-label="Undo edit"]').click();
  cy.get(source).should("have.value", "");
  cy.get(review).should("be.enabled");
  expectNoReviewWrites();
}

/**
 * Check the highest-priority status badge and disabled action on an owned draft.
 * @param {object} overrides - Broker CI or review fields.
 * @param {string} label - Expected badge label.
 * @returns {void} Checks that no submission or description change is sent.
 */
function expectBlockedReview(overrides, label) {
  openReview({ ...draft, ...overrides });
  cy.get(`${header} a[aria-label="${label}"]`).should("be.visible");
  cy.get(review).should("be.disabled");
  expectNoReviewWrites();
}

/**
 * Open a draft with checks in progress.
 * @returns {void} Checks that pending CI blocks review.
 */
export function blockPendingChecks() {
  expectBlockedReview({ ci_status: "pending" }, "Checks running");
}

/**
 * Open a draft with unsuccessful checks.
 * @returns {void} Checks that failed CI blocks review.
 */
export function blockFailedChecks() {
  expectBlockedReview({ ci_status: "failure" }, "Checks failed");
}

/**
 * Keep CI successful to isolate the reviewer decision.
 * @returns {void} Checks that requested changes alone block review.
 */
export function blockRequestedChanges() {
  expectBlockedReview(
    { review_status: "changes_requested" },
    "Changes requested",
  );
}

/**
 * Combine a failed check and outstanding reviewer feedback.
 * @returns {void} Checks that the requested changes badge takes precedence.
 */
export function prioritiseRequestedChanges() {
  expectBlockedReview(
    { ci_status: "failure", review_status: "changes_requested" },
    "Changes requested",
  );
  cy.get(`${header} a[aria-label="Checks failed"]`).should("not.exist");
}

/**
 * Change the next broker response while leaving the initial dialog open.
 * @param {object} updates - New PR fields returned at confirmation time.
 * @returns {void} Checks that the stale action is stopped before either write.
 */
function invalidateConfirmation(updates) {
  const update = openReview();
  openConfirmation();
  cy.get(`${dialog} textarea`).type("Ready for review");
  cy.get(confirm).should("be.enabled");
  cy.then(() => update(updates));
  cy.get(confirm).click();
  cy.wait("@details");
  cy.get(`${dialog} [role="alert"]`).should("be.visible");
  cy.get(dialog).should("have.attr", "aria-busy", "false");
  cy.get(confirm).should("be.disabled");
  expectNoReviewWrites();
  cy.contains(`${dialog} button`, "Cancel").click();
  cy.get(review).should("be.disabled");
}

/**
 * Move the branch to another owner before confirming review.
 * @returns {void} Checks the refreshed owner and disabled management action.
 */
export function recheckOwnership() {
  invalidateConfirmation({ head_branch: collaboratorDraft.head_branch });
  cy.contains(`${header} span`, "@bob").should("be.visible");
}

/**
 * Fail CI between opening and confirming the review dialog.
 * @returns {void} Checks the refreshed failure badge and disabled action.
 */
export function recheckEligibility() {
  invalidateConfirmation({ ci_status: "failure" });
  cy.get(`${header} a[aria-label="Checks failed"]`).should("be.visible");
}
