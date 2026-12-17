import { mockSessionCreation, mockEmptyTree } from "./sessions.js";
import { branchFixture } from "../fixtures/chat/publishing.js";
import { session } from "../fixtures/git/changes.js";
import sessions from "../fixtures/git/sessions.json";

export const composer = 'textarea[aria-label="Describe a change"]';
export const card = '[aria-label="Generated file changes"]';
export const saved = 'section[aria-label="Session"]';

/** Submit a turn from either the starter or a saved workspace. */
export function send(text = "Write a coastal report") {
  cy.get(composer).should("be.enabled").type(text);
  cy.get('button[aria-label="Send (Enter)"]').click();
}

/** Serve a new or existing branch. Overrides can withhold a receipt independently of committing the files. */
export function mockBranch({
  existing = false,
  pr = session,
  initial,
  create,
  publish,
  read,
} = {}) {
  let branch;
  if (existing) {
    mockEmptyTree();
    branch = branchFixture(pr, initial);
  } else {
    mockSessionCreation((req, draft) => {
      expect(branch, "only one draft creation").to.be.undefined;
      branch = branchFixture({ ...draft, body: req.body.body });
      req.reply(create?.(branch.head) ?? { body: branch.head });
    });
    cy.intercept({ method: "GET", pathname: "/api/git/pulls" }, (req) => {
      if (branch)
        req.reply({
          body: { pull_requests: [branch.head, ...sessions.pull_requests] },
        });
    }).as("lookup");
  }
  cy.intercept(
    { method: "GET", pathname: /^\/api\/git\/pulls\/\d+$/ },
    (req) => {
      expect(new URL(req.url).pathname).to.equal(
        `/api/git/pulls/${branch.head.number}`,
      );
      req.reply({ body: branch.head });
    },
  ).as("details");
  cy.intercept("GET", "/api/git/pulls/*/files", (req) =>
    req.reply({ body: branch.changes() }),
  ).as("changes");
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
    const { path, ref } = req.query;
    req.reply(read?.(path, ref, branch) ?? branch.read(path, ref));
  }).as("revision");
  cy.intercept("POST", "/api/git/publish", async (req) => {
    expect(req.body.target_branch).to.equal(branch.head.head_branch);
    const result = await publish?.(req.body, branch);
    req.reply(result ?? { body: branch.commit(req.body.files) });
  }).as("publish");
}
