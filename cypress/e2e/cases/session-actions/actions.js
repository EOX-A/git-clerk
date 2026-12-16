import repository from "../../../fixtures/git/repository.json";
import sessions from "../../../fixtures/git/sessions.json";
import { mockEmptyTree } from "../../../support/sessions.js";

const active = sessions.pull_requests.find(({ number }) => number === 45);
const other = sessions.pull_requests.find(({ number }) => number === 42);
const header = 'header[aria-label="Session navigation"]';
const list = '[aria-label="Session list"]';
const options = `${header} button[aria-label="Session options"]`;
const dialog = 'dialog[role="alertdialog"][open]';
const input = `${dialog} input`;
const confirm = `${dialog} button[type="submit"]`;
const copy = `${header} button[aria-label="Copy branch name"]`;
const toast = '[role="status"][aria-live="polite"]';

/**
 * Open the current draft and serve mutable details for the intended action target.
 * Writes to any other PR fall through to the shared unexpected-request guard.
 * @param {object} [target] - PR fixture selected in the menu.
 * @returns {void} Registers isolated broker responses and visits the workspace.
 */
function openSession(target = active) {
  const path = `/api/git/pulls/${target.number}`;
  const current = `/api/git/pulls/${active.number}`;
  let details = { ...target };
  if (target.number !== active.number) {
    cy.intercept("GET", current, { body: active });
  }
  cy.intercept("GET", path, (req) => req.reply({ body: details }));
  cy.intercept("GET", `${current}/files`, { fixture: "git/files-empty.json" });
  mockEmptyTree();
  cy.intercept("PATCH", `${path}/rename`, (req) => {
    details = { ...details, title: req.body.title };
    req.reply({ body: details });
  }).as("rename");
  cy.intercept({ method: "DELETE", pathname: path }, (req) => {
    details = { ...details, state: "closed" };
    req.reply({ body: details });
  }).as("deleteSession");

  cy.visit(`/${active.number}`);
  cy.get(`${header} h1`).should("contain.text", active.title);
}

/**
 * Locate a session by stable PR number, including after its title changes.
 * @param {object} session - PR fixture identifying the row.
 * @returns {Cypress.Chainable} The session's sidebar button.
 */
function row(session) {
  return cy.get(
    `${list} li > button[aria-label*="Session #${session.number},"]`,
  );
}

/**
 * Open an action from the top bar or a specific sidebar row.
 * Focus reveals the keyboard-accessible menu on unselected rows.
 * @param {string} label - Action menu item text.
 * @param {object} [sidebarSession] - Sidebar target, omitted for top bar actions.
 * @returns {void} Verifies which PR is about to change.
 */
function openAction(label, sidebarSession) {
  if (sidebarSession) {
    row(sidebarSession).focus();
    cy.get(
      `${list} button[aria-label="More options for ${sidebarSession.title}"]`,
    ).click();
  } else {
    cy.get(options).click();
  }
  cy.contains('[role="menuitem"]', label).click();
  cy.get(dialog)
    .should("be.visible")
    .and("contain.text", `session #${(sidebarSession ?? active).number}`);
}

/**
 * Confirm a new title and check the exact write and refreshed sidebar row.
 * @param {object} target - PR fixture being renamed.
 * @param {string} title - Expected trimmed title.
 * @returns {void} Queues the broker and UI assertions.
 */
function submitRename(target, title) {
  cy.get(input).clear();
  cy.get(input).type(`  ${title}  `);
  cy.get(confirm).click();
  cy.wait("@rename").its("request.body").should("deep.equal", { title });
  cy.get(dialog).should("not.exist");
  row(target)
    .should("contain.text", title)
    .and("not.contain.text", target.title);
  cy.get("@rename.all").should("have.length", 1);
  cy.get("@deleteSession.all").should("have.length", 0);
}

/**
 * Check the active PR identity, localized update time and provider links.
 * @returns {void} Verifies the destinations without visiting GitHub.
 */
export function showSessionDetails() {
  openSession();
  const updated = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(active.updated_at));
  cy.get(header).within(() => {
    cy.get(`a[aria-label="Session #${active.number}"]`)
      .should("have.text", `#${active.number}`)
      .and("have.attr", "href", active.html_url);
    cy.contains("span", repository.repo).should("be.visible");
    cy.contains("span", "@alice").should("be.visible");
    cy.contains("span", active.head_branch).should("be.visible");
    cy.contains("span", "Drafts").should("be.visible");
    cy.get('a[aria-label="Checks passed"]')
      .should("be.visible")
      .and("have.attr", "href", `${active.html_url}/checks`);
    cy.get("time").should("have.attr", "datetime", active.updated_at);
    cy.get("time").should("have.text", `Last updated ${updated}`);
  });
  cy.get(options).click();
  cy.contains('a[role="menuitem"]', "View session").should(
    "have.attr",
    "href",
    active.html_url,
  );
}

/**
 * Stub both clipboard APIs to avoid touching the user's clipboard.
 * @param {boolean} allowWrite - Whether writeText succeeds.
 * @param {boolean} [allowFallback] - Whether the selected-text fallback succeeds.
 * @returns {void} Verifies the branch passed to the primary API.
 */
function clickCopy(allowWrite, allowFallback = false) {
  cy.clock(0, ["setTimeout", "clearTimeout"]);
  cy.window().then((win) => {
    const { document, navigator } = win;
    if (document.featurePolicy) {
      cy.stub(document.featurePolicy, "allowsFeature")
        .withArgs("clipboard-write")
        .returns(true);
    }
    const write = cy.stub(navigator.clipboard, "writeText").as("write");
    if (allowWrite) write.resolves();
    else write.rejects(new Error("Clipboard denied"));
    cy.stub(document, "execCommand")
      .callsFake(() => {
        const field = document.activeElement;
        expect(
          field.value.slice(field.selectionStart, field.selectionEnd),
        ).to.equal(active.head_branch);
        return allowFallback;
      })
      .as("fallback");
  });
  cy.get(copy).click();
  cy.get("@write").should(
    "have.been.calledOnceWithExactly",
    active.head_branch,
  );
}

/**
 * Copy the branch and advance the button and toast timers independently.
 * @returns {void} Checks the success message, copied value and automatic reset.
 */
export function copyBranch() {
  openSession();
  clickCopy(true);
  cy.get("@fallback").should("not.have.been.called");
  cy.get(`${header} button[aria-label="Copied"]`).should("exist");
  cy.get(toast)
    .should("contain.text", "Branch name copied")
    .and("contain.text", active.head_branch);
  cy.tick(2000);
  cy.get(copy).should("be.visible");
  cy.get(toast).should("contain.text", "Branch name copied");
  cy.tick(1500);
  cy.get(toast).should("not.contain.text", "Branch name copied");
}

/**
 * Simulate an embedded browser denying the async clipboard write.
 * @returns {void} Checks success feedback and cleanup of the selected text field.
 */
export function copyBranchWithFallback() {
  openSession();
  clickCopy(false, true);
  cy.get("@fallback").should("have.been.calledOnceWithExactly", "copy");
  cy.get(toast).should("contain.text", "Branch name copied");
  cy.get(`${header} button[aria-label="Copied"]`).should("be.visible");
  cy.get("body > textarea[readonly]").should("not.exist");
}

/**
 * Fail the primary and fallback clipboard writes.
 * @returns {void} Checks manual copying guidance and dismissal.
 */
export function reportCopyFailure() {
  openSession();
  clickCopy(false);
  cy.get("@fallback").should("have.been.calledOnceWithExactly", "copy");
  cy.get(toast).should(
    "contain.text",
    "Could not copy. Select the branch name and copy it manually.",
  );
  cy.get(`${header} button[aria-label^="Could not copy"]`).should("be.visible");
  cy.get('button[aria-label="Dismiss notification"]').click();
  cy.get(toast).should("not.contain.text", "Could not copy");
}

/**
 * Try unchanged, empty and whitespace-only names in the top bar dialog.
 * @returns {void} Checks that only a valid edit updates the sidebar and header.
 */
export function renameFromTopbar() {
  openSession();
  openAction("Rename session");
  cy.get(input).should("have.value", active.title);
  cy.get(confirm).should("be.disabled");
  cy.get(input).clear();
  cy.get(confirm).should("be.disabled");
  cy.get(input).type("   ");
  cy.get(confirm).should("be.disabled");
  cy.get(input).type(active.title);
  cy.get(confirm).should("be.disabled");
  cy.get("@rename.all").should("have.length", 0);
  submitRename(active, "Coastal survey");
  cy.get(`${header} h1`).should("contain.text", "Coastal survey");
}

/**
 * Rename the current draft through its sidebar menu.
 * @returns {void} Checks both surfaces without reloading the workspace.
 */
export function renameFromSidebar() {
  openSession();
  openAction("Rename session", active);
  submitRename(active, "Tidal observations");
  cy.get(`${header} h1`).should("contain.text", "Tidal observations");
}

/**
 * Dismiss a modified rename form and an open deletion prompt.
 * @returns {void} Checks that neither broker write runs.
 */
export function cancelSessionActions() {
  openSession();
  openAction("Rename session");
  cy.get(input).type(" revised");
  cy.get(confirm).should("be.enabled");
  cy.contains(`${dialog} button`, "Cancel").click();
  cy.get(dialog).should("not.exist");
  openAction("Delete session", active);
  cy.contains(`${dialog} button`, "Cancel").click();
  cy.get(dialog).should("not.exist");
  cy.get("@rename.all").should("have.length", 0);
  cy.get("@deleteSession.all").should("have.length", 0);
  cy.get(`${header} h1`).should("contain.text", active.title);
  row(active).should(
    "have.attr",
    "aria-label",
    `${active.title}, Session #${active.number}, @alice, Drafts`,
  );
}

/**
 * Confirm deletion of the owned open draft after checking the safe default focus.
 * @returns {void} Checks the branch deletion flag and the retained closed PR.
 */
export function deleteSession() {
  openSession();
  openAction("Delete session");
  cy.contains(`${dialog} button`, "Cancel").should("have.focus");
  cy.get(confirm).click();
  cy.wait("@deleteSession")
    .its("request.query.delete_branch")
    .should("eq", "true");
  cy.get(dialog).should("not.exist");
  cy.get("@deleteSession.all").should("have.length", 1);
  cy.contains(`${header} span`, "Closed").should("be.visible");
  row(active).should(
    "have.attr",
    "aria-label",
    `${active.title}, Session #${active.number}, @alice, Closed`,
  );
  cy.get(options).click();
  cy.contains('[role="menuitem"]', "Delete session").should("be.disabled");
}

/**
 * Change another owned PR without switching away from the active draft.
 * @returns {void} Checks the targeted request, updated row and unchanged selection.
 */
export function renameAnotherSession() {
  openSession(other);
  openAction("Rename session", other);
  cy.get(input).should("have.value", other.title);
  submitRename(other, "Cloud atlas");
  cy.location("pathname").should("eq", `/${active.number}`);
  cy.get(`${header} h1`).should("contain.text", active.title);
  row(active)
    .should("contain.text", active.title)
    .and("have.attr", "aria-current", "page");
  row(other).should("not.have.attr", "aria-current");
}
