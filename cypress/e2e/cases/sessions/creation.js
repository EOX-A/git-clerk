import { mockConfig } from "../../../support/config.js";
import { mockSessionCreation } from "../../../support/sessions.js";
import repository from "../../../fixtures/git/repository.json";
import sessions from "../../../fixtures/git/sessions.json";
import created from "../../../fixtures/git/session-created.json";
import narrative from "../../../fixtures/narrative.json";

const nameInput = "#new-session-name";
const submit =
  'form[aria-labelledby="create-session-title"] button[type="submit"]';
const composer = 'textarea[aria-label="Describe a change"]';
const list = '[aria-label="Session list"]';
const blankSession = "Start with a blank session";
const blankNarrative = "Start with a blank narrative";

/**
 * Open the inline form from the starter and submit a name.
 * @param {string} [title] - User-entered session name.
 * @returns {void} Queues the form interactions.
 */
function submitName(title = created.title) {
  cy.contains("button", blankSession).click();
  cy.get(nameInput).type(title);
  cy.get(submit).click();
}

/**
 * Wait for a specific workspace and verify the selected sidebar entry.
 * @param {number} [number] - Expected draft number.
 * @returns {void} Queues route, header and sidebar checks.
 */
function expectDraft(number = created.number) {
  cy.location("pathname").should("eq", `/${number}`);
  cy.get(`a[aria-label="Session #${number}"]`).should("be.visible");
  cy.get(`${list} button[aria-current="page"]`)
    .should("have.length", 1)
    .and(
      "have.attr",
      "aria-label",
      `${created.title}, Session #${number}, @alice, Drafts`,
    );
}

/**
 * Create a blank draft on the configured repository's default branch.
 * @returns {void} Checks the write payload and the selected session.
 */
export function createBlankSession() {
  mockSessionCreation();
  cy.visit("/");
  submitName();
  cy.wait("@createSession")
    .its("request.body")
    .should((body) => {
      expect(body).to.include({
        title: created.title,
        draft: true,
        base_branch: repository.default_branch,
      });
      expect(body.head_branch).to.match(
        /^session\/alice\/new-observations-[a-f0-9]{8}$/,
      );
      expect(body).not.to.have.property("initial_files");
    });
  expectDraft();
  cy.get("@createSession.all").should("have.length", 1);
}

/**
 * Follow the generated Markdown path from the dialog to the open document.
 * @returns {void} Checks the seeded content, active tab and collapsed chat.
 */
export function createBlankNarrative() {
  mockConfig({ preset: narrative });
  mockSessionCreation();
  cy.visit("/");
  cy.contains("button", blankNarrative).click();
  cy.get("dialog[open]").should("be.visible");
  cy.get(nameInput).type(created.title);
  cy.get(submit).click();
  cy.wait("@createSession").then(({ request }) => {
    const files = request.body.initial_files;
    expect(request.body).to.include({ draft: true, title: created.title });
    const [path] = Object.keys(files);
    expect(path).to.match(/^stories\/new-observations-[a-f0-9]{8}\.md$/);
    expect(files).to.deep.equal({ [path]: "" });
    cy.wait("@initialFile").its("request.query.path").should("eq", path);
    cy.get('[aria-label="Open files"] [aria-selected="true"]').should(
      "have.attr",
      "title",
      path,
    );
    cy.get(`textarea[aria-label="Source for ${path}"]`).should(
      "have.value",
      "",
    );
  });
  expectDraft();
  cy.get('button[aria-label="Expand chat"]').should("be.visible");
  cy.get("@createSession.all").should("have.length", 1);
}

/**
 * Cancel the naming dialog before starting a draft.
 * @returns {void} Checks focus restoration and absence of writes.
 */
export function cancelNarrative() {
  mockConfig({ preset: narrative });
  mockSessionCreation();
  cy.visit("/");
  cy.contains("button", blankNarrative).click();
  cy.get(nameInput).type(created.title);
  cy.contains("dialog button", "Cancel").click();
  cy.get("dialog").should("not.be.visible");
  cy.contains("button", blankNarrative).should("have.focus");
  cy.get("@createSession.all").should("have.length", 0);
}

/**
 * Exercise history-backed and direct manual navigation.
 * @returns {void} Checks that leaving the form preserves unrelated query parameters.
 */
export function returnFromManualForm() {
  mockSessionCreation();
  cy.visit("/");
  cy.contains("button", blankSession).click();
  cy.location("search").should("eq", "?start=manual");
  cy.contains("button", "Back to start").click();
  cy.location("search").should("eq", "");
  cy.contains("button", blankSession).should("be.visible");
  cy.visit("/?start=manual&lang=en");
  cy.get(nameInput).should("be.visible");
  cy.contains("button", "Back to start").click();
  cy.location("search").should("eq", "?lang=en");
  cy.get(composer).should("be.visible");
  cy.get("@createSession.all").should("have.length", 0);
}

/**
 * Check the input boundary and trimming at the broker request.
 * @returns {void} Queues invalid, maximum-length and padded name checks.
 */
export function validateSessionName() {
  mockSessionCreation();
  cy.visit("/?start=manual");
  cy.get(submit).should("be.disabled");
  cy.get(nameInput).type("   ");
  cy.get(submit).should("be.disabled");
  cy.get(nameInput).clear();
  cy.get(nameInput).type("x".repeat(257), { delay: 0 });
  cy.get(nameInput).should("have.value", "x".repeat(256));
  cy.get(submit).should("be.enabled");
  cy.get(nameInput).clear();
  cy.get(nameInput).type(`  ${created.title}  `);
  cy.get(submit).click();
  cy.wait("@createSession")
    .its("request.body.title")
    .should("eq", created.title);
  expectDraft();
}

/**
 * Name two drafts identically in the same app session.
 * @returns {void} Checks distinct branches and both sidebar entries.
 */
export function createSameTitleTwice() {
  mockSessionCreation();
  cy.visit("/");
  submitName();
  expectDraft();
  cy.get('button[aria-label="New session"]').click();
  submitName();
  expectDraft(created.number + 1);
  cy.get("@createSession.all").should((requests) => {
    expect(requests).to.have.length(2);
    const branches = requests.map(({ request }) => request.body.head_branch);
    expect(new Set(branches).size).to.equal(2);
  });
  cy.get(`${list} button[aria-label^="${created.title}, Session #"]`).should(
    "have.length",
    2,
  );
}

/**
 * Keep the POST pending while attempting a second submit and a route change.
 * @returns {void} Checks busy guards and exactly one completed creation.
 */
export function guardPendingCreation() {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  mockSessionCreation((req, draft) =>
    gate.then(() => req.reply({ body: draft })),
  );
  cy.visit("/");
  submitName();
  cy.get(submit).should("be.disabled").and("contain.text", "Creating");
  cy.get(nameInput).should("be.disabled");
  cy.contains("button", "Back to start").should("be.disabled");
  cy.get(nameInput).closest("form").submit();
  cy.contains(`${list} button`, "Ocean observations").click();
  cy.location("search").should("eq", "?start=manual");
  cy.get(submit).should("be.disabled");
  cy.then(() => release());
  expectDraft();
  cy.get("@createSession.all").should("have.length", 1);
}

/**
 * Simulate a committed draft whose creation response never reached the browser.
 * @returns {void} Checks branch reconciliation before the app opens the recovered PR.
 */
export function recoverLostCreation() {
  let recovered;
  mockSessionCreation((req, draft) => {
    recovered = draft;
    // The PR exists, but the gateway timed out before returning its number.
    req.reply({ statusCode: 504, fixture: "git/unavailable.json" });
  });
  cy.intercept({ method: "GET", pathname: "/api/git/pulls" }, (req) => {
    if (!recovered) return;
    req.alias = "reconcile";
    // A title match alone would open the wrong session.
    const [older, ...rest] = sessions.pull_requests;
    const sameTitle = { ...older, title: recovered.title };
    req.reply({ body: { pull_requests: [sameTitle, ...rest, recovered] } });
  });
  cy.visit("/");
  cy.wait("@sessions");
  submitName();
  cy.wait("@createSession").its("response.statusCode").should("eq", 504);
  cy.get('form [role="alert"]').should("be.visible");
  cy.get(nameInput).should("be.disabled");
  cy.contains("button", "Retry").click();
  cy.wait("@reconcile");
  expectDraft();
  cy.get("@createSession.all").should("have.length", 1);
}

/**
 * Fail the first detail read after the POST returned a PR number.
 * @returns {void} Checks that Retry reloads the existing PR.
 */
export function retryDraftDetails() {
  mockSessionCreation();
  cy.intercept(
    { method: "GET", pathname: `/api/git/pulls/${created.number}`, times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  ).as("failedRead");
  cy.visit("/");
  submitName();
  cy.wait("@failedRead");
  cy.get('form [role="alert"]').should("contain.text", "Service unavailable");
  cy.get(nameInput).should("be.disabled");
  cy.contains("button", "Retry").click();
  cy.wait("@draftDetails");
  expectDraft();
  cy.get("@createSession.all").should("have.length", 1);
}

/**
 * Disable manual creation even when the URL requests it.
 * @returns {void} Checks that only chat remains available.
 */
export function showChatOnly() {
  mockConfig({ features: { manualSessionCreation: false } });
  cy.visit("/?start=manual");
  cy.get(composer).should("be.visible");
  cy.get(nameInput).should("not.exist");
  cy.contains("button", blankSession).should("not.exist");
}

/**
 * Disable chat and enter the manual form without an extra click.
 * @returns {void} Checks the available controls and draft creation.
 */
export function showManualOnly() {
  mockConfig({ enabled: false });
  mockSessionCreation();
  cy.visit("/");
  cy.get(nameInput).should("be.visible");
  cy.get(composer).should("not.exist");
  cy.contains("button", "Back to start").should("not.exist");
  cy.get(nameInput).type(created.title);
  cy.get(submit).click();
  expectDraft();
}

/**
 * Disable both ways of starting a session.
 * @returns {void} Checks the fallback and absence of creation controls.
 */
export function showDisabledStarter() {
  mockConfig({ enabled: false, features: { manualSessionCreation: false } });
  cy.visit("/");
  cy.contains("AI chat is disabled for this instance.").should("be.visible");
  cy.get(composer).should("not.exist");
  cy.get(nameInput).should("not.exist");
  cy.contains("button", blankSession).should("not.exist");
}

/**
 * Deny push access for both the starter and a direct manual link.
 * @returns {void} Checks that the UI cannot create a PR.
 */
export function blockReadOnlyCreation() {
  cy.intercept(
    { method: "GET", pathname: "/api/git/repo" },
    { body: { ...repository, permissions: { push: false } } },
  );
  mockSessionCreation();
  cy.visit("/");
  cy.contains("This repository is read-only").should("be.visible");
  cy.contains("button", blankSession).should("be.disabled");
  cy.visit("/?start=manual");
  cy.contains("You cannot create a new session.").should("be.visible");
  cy.get(nameInput).should("be.disabled");
  cy.get(submit).should("be.disabled");
  cy.get("@createSession.all").should("have.length", 0);
}
