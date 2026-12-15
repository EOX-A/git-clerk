import sessions from "../../../fixtures/git/sessions.json";
import firstPage from "../../../fixtures/git/sessions-page.js";
import created from "../../../fixtures/git/session-created.json";

const list = '[aria-label="Session list"]';
const rows = `${list} li > button[aria-label]`;
const filters = 'button[aria-label="Filter and sort sessions"]';
const first = {
  method: "GET",
  pathname: "/api/git/pulls",
  query: { page: "1" },
};
const next = { ...first, query: { page: "2" } };
const mine = [45, 44, 43, 42];

/**
 * Check the exact sequence of rendered rows including any duplicates.
 * @param {number[]} numbers - Expected session numbers in sidebar order.
 * @returns {void} Queues a retryable assertion.
 */
function expectOrder(numbers) {
  cy.get(rows).should(($rows) => {
    const actual = Array.from($rows, (row) =>
      Number(row.getAttribute("aria-label").match(/Session #(\d+)/)[1]),
    );
    expect(actual).to.deep.equal(numbers);
  });
}

/**
 * Hold one fixture response until the test has inspected the pending UI.
 * @param {object} matcher - Request to hold on its first occurrence.
 * @param {string} fixture - Response fixture relative to cypress/fixtures.
 * @returns {Function} Releases the pending response when called in cy.then().
 */
function holdResponse(matcher, fixture) {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  cy.intercept({ ...matcher, times: 1 }, (req) =>
    gate.then(() => req.reply({ fixture })),
  );
  return () => release();
}

/**
 * Provide the empty workspace opened when selecting or creating a session.
 * @param {number} number - Session whose changed files are requested.
 * @returns {void} Registers the file and directory fixtures.
 */
function mockEmptyWorkspace(number) {
  cy.intercept("GET", `/api/git/pulls/${number}/files`, {
    fixture: "git/files-empty.json",
  });
  cy.intercept(
    { method: "GET", pathname: "/api/git/tree" },
    { fixture: "git/tree-empty.json" },
  );
}

/**
 * Inspect loading indicators and then all four session status labels.
 * @returns {void} Queues the initial sidebar checks.
 */
export function showSessionList() {
  const release = holdResponse(first, "git/sessions.json");
  cy.visit("/");
  cy.get(list).should("have.attr", "aria-busy", "true");
  cy.get(`${list} [role="status"]`).should("contain.text", "Loading sessions");
  cy.then(release);
  cy.get(list).should("have.attr", "aria-busy", "false");
  const labels = [
    "Ocean observations, Session #45, @alice, Drafts",
    "Reef survey, Session #44, @alice, Published",
    "Alpine ice, Session #43, @alice, Closed",
    "Cloud cover, Session #42, @alice, Under review",
  ];
  cy.get(rows).should(($rows) => {
    expect(
      Array.from($rows, (row) => row.getAttribute("aria-label")),
    ).to.deep.equal(labels);
  });
  cy.get(rows)
    .first()
    .should("contain.text", "Ocean observations")
    .and("contain.text", "#45")
    .and("contain.text", "@alice");
}

/**
 * Show the empty state after a successful empty response.
 * @returns {void} Queues the empty-state assertions.
 */
export function showEmptySessionList() {
  cy.intercept(first, { fixture: "git/sessions-empty.json" });
  cy.visit("/");
  cy.get(list).should("contain.text", "No sessions yet.");
  cy.get(rows).should("not.exist");
}

/**
 * Fail the first request and use the shared fixture on retry.
 * @returns {void} Queues the recovery checks.
 */
export function retrySessionList() {
  cy.intercept(
    { ...first, times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  );
  cy.visit("/");
  cy.get(`${list} [role="alert"]`).should(
    "contain.text",
    "Could not load sessions",
  );
  cy.get(list).contains("button", "Retry").click();
  expectOrder(mine);
  cy.get(`${list} [role="alert"]`).should("not.exist");
}

/**
 * Identify ownership by branch even with a shared broker author.
 * @returns {void} Queues scope toggles and row assertions.
 */
export function switchSessionScope() {
  cy.visit("/");
  expectOrder(mine);
  cy.get(filters).click();
  cy.get('input[name="session-scope"][value="true"]').should("be.checked");
  cy.contains("#session-filter-panel label", "All sessions").click();
  expectOrder([...mine, 41]);
  cy.get(rows).last().should("contain.text", "@bob");
  cy.contains("#session-filter-panel label", "My sessions").click();
  expectOrder(mine);
}

/**
 * Inspect scope counts while another page is pending, then combine statuses.
 * @returns {void} Queues progressive count and multi-select assertions.
 */
export function filterByStatus() {
  cy.intercept(first, { body: firstPage });
  const release = holdResponse(next, "git/sessions-next.json");
  cy.visit("/");
  expectOrder(mine);
  cy.get(filters).click();
  for (const status of ["draft", "open", "merged", "closed"]) {
    cy.get(`#status-count-${status}`).should("have.text", "1");
  }
  cy.contains("#session-filter-panel label", "All sessions").click();
  cy.get("#status-count-draft").should("have.text", "97");
  cy.contains("#session-filter-panel label", "My sessions").click();
  cy.get('button[aria-label="Drafts"]').click();
  expectOrder([45]);
  cy.then(release);
  cy.get("#status-count-draft").should("have.text", "2");
  expectOrder([45, 40]);
  cy.get('button[aria-label="Under review"]').click();
  expectOrder([45, 42, 40]);
  cy.get('button[aria-label="Published"]').click();
  expectOrder([45, 44, 42, 40]);
  cy.get('button[aria-label="Closed"]').click();
  expectOrder([...mine, 40]);
  cy.get('button[aria-label="Drafts"]').click();
  expectOrder([44, 43, 42]);
}

/**
 * Use distinct fixture orders for every sort and check the reset control.
 * @returns {void} Queues sort and filter assertions.
 */
export function sortSessions() {
  cy.visit("/");
  cy.get(filters).click();
  cy.contains("#session-filter-panel label", "Recent activity").click();
  expectOrder([44, 43, 45, 42]);
  cy.contains("#session-filter-panel label", "Session number").click();
  expectOrder(mine);
  cy.contains("#session-filter-panel label", "Title").click();
  expectOrder([43, 42, 45, 44]);
  cy.contains("#session-filter-panel label", "Status").click();
  expectOrder([45, 42, 44, 43]);
  cy.get('button[aria-label="Closed"]').click();
  expectOrder([43]);
  cy.get(filters).click();
  cy.get('button[aria-label="Clear filters and sorting"]').click();
  expectOrder(mine);
  cy.get(filters).click();
  cy.get('input[name="session-sort"][value="pr"]').should("be.checked");
  cy.get('#session-filter-panel [aria-pressed="true"]').should("not.exist");
}

/**
 * Open a PR, collapse the sidebar and return to the starter.
 * @returns {void} Queues persistence checks in both views.
 */
export function preserveFilters() {
  cy.intercept("GET", "/api/git/pulls/45", {
    body: sessions.pull_requests.find((pr) => pr.number === 45),
  });
  mockEmptyWorkspace(45);
  cy.visit("/");
  cy.get(filters).click();
  cy.contains("#session-filter-panel label", "All sessions").click();
  cy.get('button[aria-label="Drafts"]').click();
  cy.contains("#session-filter-panel label", "Title").click();
  cy.get(filters).click();
  expectOrder([41, 45]);
  cy.get(rows).contains("Ocean observations").click();
  cy.location("pathname").should("eq", "/45");
  cy.get('a[aria-label="Session #45"]').should("be.visible");
  cy.get('button[aria-label="Collapse sidebar"]').click();
  cy.get(list).should("not.exist");
  cy.get('button[aria-label="Expand sidebar"]').click();
  expectOrder([41, 45]);
  cy.get('button[aria-label="New session"]').click();
  cy.location("pathname").should("eq", "/");
  expectOrder([41, 45]);
}

/**
 * The second fixture overlaps page one by one row and adds one new session.
 * @returns {void} Queues partial failure and retry assertions.
 */
export function retryNextPage() {
  cy.intercept(first, { body: firstPage }).as("pageOne");
  cy.intercept(next, { fixture: "git/sessions-next.json" }).as("retryPage");
  cy.intercept(
    { ...next, times: 1 },
    { statusCode: 503, fixture: "git/unavailable.json" },
  );
  cy.visit("/");
  cy.get(`${list} [role="alert"]`).should("be.visible");
  expectOrder(mine);
  cy.get(list).contains("button", "Retry").click();
  cy.wait("@retryPage").its("request.query.page").should("eq", "2");
  expectOrder([...mine, 40]);
  cy.get("@pageOne.all").should("have.length", 1);
  cy.get(`${list} [role="alert"]`).should("not.exist");
}

/**
 * Create a session while the initial page-two request is pending.
 * @returns {void} Checks that the resumed scan retains the new draft exactly once.
 */
export function createDuringPagination() {
  cy.intercept(first, { body: firstPage });
  cy.intercept(next, { fixture: "git/sessions-next.json" }).as("resumedPage");
  const release = holdResponse(next, "git/sessions-empty.json");
  // Echo the branch generated by the form in the session detail fixture.
  let branch;
  cy.intercept("POST", "/api/git/pulls", (req) => {
    branch = req.body.head_branch;
    req.reply({ body: created });
  }).as("createSession");
  cy.intercept("GET", "/api/git/pulls/46", (req) =>
    req.reply({ body: { ...created, head_branch: branch } }),
  );
  mockEmptyWorkspace(46);
  cy.visit("/");
  cy.get(list).should("contain.text", "Loading more sessions");
  cy.contains("button", "Start with a blank session").click();
  cy.get("#new-session-name").type(created.title);
  cy.contains("button", "Create session").click();
  cy.wait("@createSession").its("request.body.draft").should("eq", true);
  cy.location("pathname").should("eq", "/46");
  cy.wait("@resumedPage");
  cy.then(release);
  cy.get(list).should("have.attr", "aria-busy", "false");
  expectOrder([46, ...mine, 40]);
  cy.get(rows)
    .first()
    .should("contain.text", created.title)
    .and("have.attr", "aria-current", "page");
}
