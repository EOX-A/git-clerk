import { mockEmptyTree } from "../../../support/sessions.js";
import { mockChat } from "../../../support/chat.js";
import clarification from "../../../fixtures/chat/clarification.json";
import {
  current,
  inReview,
  relocated,
  other,
  files,
  changes,
  failures,
} from "../../../fixtures/git/refresh.js";

const path = `/api/git/pulls/${current.number}`;
const header = 'header[aria-label="Session navigation"]';
const selected = '[aria-label="Session list"] button[aria-current="page"]';
const review = `${header} button[aria-label="Submit for review"]`;
const composer = 'textarea[aria-label="Describe a change"]';
const tabs = '[aria-label="Open files"] [role="tab"]';
const alert = `${header} + div [role="alert"]`;
const retry = `${header} + div button`;
const denied =
  "The Git broker denied the request or reached a rate limit. Check access and retry later.";
const outage =
  "Could not load sessions from the Git broker. Check the connection and retry.";

/**
 * Serve the current workspace and an ordered set of PR reads.
 * The final response remains available for retries or additional polls.
 * @param {...(object|Function)} responses - Static responses or handlers in request order.
 * @returns {void} Registers fixture-backed detail, file, and tree requests.
 */
function mockWorkspace(...responses) {
  cy.intercept("GET", path, (req) => {
    const response = responses.length > 1 ? responses.shift() : responses[0];
    if (typeof response === "function") return response(req);
    req.reply(response);
  }).as("details");
  cy.intercept("GET", `${path}/files`, { body: changes }).as("changes");
  for (const file of files) {
    cy.intercept(
      {
        method: "GET",
        pathname: "/api/git/file",
        query: { path: file.path, ref: current.head_sha },
      },
      { body: file },
    );
  }
  mockEmptyTree();
}

/**
 * Freeze the polling interval while leaving rendering and chat timers running.
 * @param {...(object|Function)} refreshes - Responses to use after the initial successful load.
 * @returns {void} Opens the draft and waits for its fresh title.
 */
function openDraft(...refreshes) {
  cy.clock(Date.now(), ["setInterval", "clearInterval"]);
  mockWorkspace({ body: current }, ...refreshes);
  cy.visit(`/${current.number}`);
  cy.wait("@details");
  cy.get(`${header} h1`).should("contain.text", current.title);
}

/**
 * Dispatch the window event used by the active session's refresh listener.
 * @returns {void} Queues one focus event in the application window.
 */
function focusWorkspace() {
  cy.window().then((win) => {
    win.dispatchEvent(new win.Event("focus"));
  });
}

/**
 * Open a direct link whose sidebar title and file count are out of date.
 * @returns {void} Checks the refreshed PR identity and workspace against the detail response.
 */
export function loadDirectSession() {
  openDraft();
  cy.wait("@sessions");
  cy.get(selected).should("contain.text", current.title);
  cy.get(`${header} a[aria-label="Session #${current.number}"]`).should(
    "have.attr",
    "href",
    current.html_url,
  );
  cy.get(review).should("be.enabled");
  cy.get(tabs).should("have.length", files.length);
  cy.get("@details.all").should("have.length", 1);
}

/**
 * Delay a direct load until the user has selected and loaded another PR.
 * @returns {void} Verifies that the late response cannot change the route or workspace.
 */
export function ignoreLateSession() {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  cy.intercept("GET", path, async (req) => {
    started.resolve();
    await release.promise;
    req.reply({ body: current });
  }).as("late");
  const next = `/api/git/pulls/${other.number}`;
  cy.intercept("GET", next, { body: other });
  cy.intercept("GET", `${next}/files`, { fixture: "git/files-empty.json" }).as(
    "nextFiles",
  );
  mockEmptyTree();
  cy.visit(`/${current.number}`);
  cy.then(() => started.promise);
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.wait("@nextFiles");
  cy.get(`${header} h1`).should("contain.text", other.title);
  cy.then(() => release.resolve());
  cy.wait("@late");
  cy.location("pathname").should("eq", `/${other.number}`);
  cy.get(selected).should("contain.text", other.title);
  cy.get(`${header} h1`)
    .should("contain.text", other.title)
    .and("not.contain.text", current.title);
  cy.get(alert).should("not.exist");
}

/**
 * Exercise the exact interval boundary and a focus refresh between ticks.
 * @returns {void} Checks that both draft and under-review sessions stay current.
 */
export function pollVisibleSession() {
  openDraft(
    { body: inReview },
    { body: { ...inReview, ci_status: "success" } },
    { body: current },
  );
  cy.tick(29999);
  cy.get("@details.all").should("have.length", 1);
  cy.tick(1);
  cy.wait("@details");
  cy.contains(`${header} span`, "Under review").should("be.visible");
  cy.get(`${header} a[aria-label="Checks running"]`).should("be.visible");
  cy.tick(30000);
  cy.wait("@details");
  cy.get(`${header} a[aria-label="Checks passed"]`).should("be.visible");
  focusWorkspace();
  cy.wait("@details");
  cy.get(review).should("be.enabled");
  cy.get("@details.all").should("have.length", 4);
  cy.get("@changes.all").should("have.length", 1);
}

/**
 * Simulate a background tab without depending on the host browser's focus.
 * @returns {void} Checks that hidden ticks and focus are ignored until the tab is visible.
 */
export function skipHiddenRefresh() {
  openDraft({ body: inReview });
  cy.document().then((doc) => {
    Object.defineProperty(doc, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
  });
  cy.tick(60000);
  focusWorkspace();
  cy.get("@details.all").should("have.length", 1);
  cy.document().then((doc) => {
    delete doc.visibilityState;
  });
  focusWorkspace();
  cy.wait("@details");
  cy.contains(`${header} span`, "Under review").should("be.visible");
  cy.get("@details.all").should("have.length", 2);
}

/**
 * Hold one background refresh while another tick and focus event arrive.
 * @returns {void} Checks that refreshes never overlap and stop once the PR closes.
 */
export function skipBusyRefresh() {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  openDraft(async (req) => {
    started.resolve();
    await release.promise;
    req.reply({ body: { ...current, state: "closed" } });
  });
  cy.tick(30000);
  cy.then(() => started.promise);
  cy.tick(30000);
  focusWorkspace();
  cy.then(() => release.resolve());
  cy.wait("@details");
  cy.contains(`${header} span`, "Closed").should("be.visible");
  cy.tick(60000);
  focusWorkspace();
  cy.get("@details.all").should("have.length", 2);
}

/**
 * Verify the user's conversation, tabs, active file and dirty buffer together.
 * @param {string} prompt - Earlier chat message.
 * @param {string} edit - Local text that has not been saved.
 * @returns {void} Checks the retained workspace after failure and recovery.
 */
function expectWorkspace(prompt, edit) {
  cy.get('[aria-label="Session conversation"]')
    .should("contain.text", prompt)
    .and("contain.text", clarification.message);
  cy.get(tabs).should("have.length", files.length);
  cy.get(`${tabs}[aria-selected="true"]`).should(
    "have.attr",
    "title",
    files[1].path,
  );
  cy.get(`${tabs}[aria-selected="true"] [aria-label="Unsaved changes"]`).should(
    "exist",
  );
  cy.get(`textarea[aria-label="Source for ${files[1].path}"]`).should(
    "have.value",
    edit,
  );
  cy.contains("button", "Save changes").should("be.enabled");
}

/**
 * Fail a background refresh with a conversation and a dirty second tab open.
 * @returns {void} Verifies that Retry refreshes metadata without discarding user work.
 */
export function preserveFailedRefresh() {
  const prompt = "Draft a coastal report";
  const edit = "Local observations";
  mockChat(clarification);
  openDraft({ statusCode: 503, body: failures[503] }, { body: inReview });
  cy.get(composer).type(prompt);
  cy.get('button[aria-label="Send (Enter)"]').click();
  cy.get('[aria-label="Session conversation"]').should(
    "contain.text",
    clarification.message,
  );
  cy.get(`${tabs}[title="${files[1].path}"]`).click();
  cy.get(`textarea[aria-label="Source for ${files[1].path}"]`).type(edit);
  cy.tick(30000);
  cy.wait("@details").its("response.statusCode").should("eq", 503);
  cy.get(alert).should("have.text", outage);
  expectWorkspace(prompt, edit);
  cy.contains(retry, "Retry").click();
  cy.wait("@details");
  cy.get(alert).should("not.exist");
  cy.contains(`${header} span`, "Under review").should("be.visible");
  expectWorkspace(prompt, edit);
  cy.get("@details.all").should("have.length", 3);
  cy.get("@generate.all").should("have.length", 1);
}

/**
 * Reassign the draft to another user, then move it outside the session namespace.
 * @returns {void} Checks management, editing and chat permission changes without reloading.
 */
export function refreshPermissions() {
  const source = `textarea[aria-label="Source for ${files[0].path}"]`;
  openDraft(
    { body: relocated },
    { body: { ...current, head_branch: "feature/coastal-survey" } },
    { body: current },
  );
  cy.get(review).should("be.enabled");
  cy.get(source).should("have.prop", "readOnly", false);
  focusWorkspace();
  cy.wait("@details");
  cy.contains(`${header} span`, "@bob").should("be.visible");
  cy.get(review).should("be.disabled");
  cy.get(source).should("have.prop", "readOnly", false);
  cy.get(composer).should("be.enabled");
  focusWorkspace();
  cy.wait("@details");
  cy.get(source).should("have.prop", "readOnly", true);
  cy.get(composer).should("not.exist");
  cy.contains("button", "Save changes").should("not.exist");
  focusWorkspace();
  cy.wait("@details");
  cy.get(review).should("be.enabled");
  cy.get(source).should("have.prop", "readOnly", false);
  cy.get(composer).should("be.enabled");
}

/**
 * Fail a direct detail read and recover through the workspace's Retry button.
 * @param {number} statusCode - Broker HTTP status to return once.
 * @param {string} message - Expected user-facing explanation.
 * @returns {void} Verifies the error state and a single successful retry on the same route.
 */
function retryInitialFailure(statusCode, message) {
  mockWorkspace({ statusCode, body: failures[statusCode] }, { body: current });
  cy.visit(`/${current.number}`);
  cy.wait("@details").its("response.statusCode").should("eq", statusCode);
  cy.get(header).should("contain.text", "Session unavailable");
  cy.get(alert).should("be.visible").and("have.text", message);
  cy.get(composer).should("not.exist");
  cy.get("@changes.all").should("have.length", 0);
  cy.contains(retry, "Retry").click();
  cy.wait("@details");
  cy.location("pathname").should("eq", `/${current.number}`);
  cy.get(`${header} h1`).should("contain.text", current.title);
  cy.get(alert).should("not.exist");
  cy.get(tabs).should("have.length", files.length);
  cy.get("@details.all").should("have.length", 2);
}

/**
 * Check the sign-in guidance for an expired login.
 * @returns {void} Exercises recovery after HTTP 401.
 */
export function retryExpiredSession() {
  retryInitialFailure(
    401,
    "Your workspace session expired. Sign in again and retry.",
  );
}

/**
 * Check the access-denied explanation.
 * @returns {void} Exercises recovery after HTTP 403.
 */
export function retryDeniedSession() {
  retryInitialFailure(403, denied);
}

/**
 * Check the unavailable session explanation.
 * @returns {void} Exercises recovery after HTTP 404.
 */
export function retryMissingSession() {
  retryInitialFailure(
    404,
    "The repository or session is unavailable to this account.",
  );
}

/**
 * Check the broker rate-limit guidance.
 * @returns {void} Exercises recovery after HTTP 429.
 */
export function retryRateLimitedSession() {
  retryInitialFailure(429, denied);
}

/**
 * Check the generic broker outage notice.
 * @returns {void} Exercises recovery after HTTP 503.
 */
export function retryBrokerOutage() {
  retryInitialFailure(503, outage);
}

/**
 * Fail repository discovery before the initial PR read.
 * @returns {void} Checks the specific configuration message and reconnects on Retry.
 */
export function retryMissingRepository() {
  mockWorkspace({ body: current });
  cy.intercept(
    { method: "GET", pathname: "/api/git/repo", times: 1 },
    { statusCode: 404, body: failures[404] },
  ).as("missingRepo");
  cy.visit(`/${current.number}`);
  cy.wait("@missingRepo");
  cy.get(alert).should(
    "contain.text",
    "The Git broker could not load the repository.",
  );
  cy.get("@details.all").should("have.length", 0);
  cy.contains(retry, "Retry").click();
  cy.wait("@repository");
  cy.wait("@details");
  cy.get(`${header} h1`).should("contain.text", current.title);
  cy.get(alert).should("not.exist");
}
