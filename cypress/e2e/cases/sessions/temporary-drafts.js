import { mockChat } from "../../../support/chat.js";
import { mockSessionCreation } from "../../../support/sessions.js";
import title from "../../../fixtures/chat/title.json";
import clarification from "../../../fixtures/chat/clarification.json";
import reply from "../../../fixtures/chat/draft.json";
import created from "../../../fixtures/git/session-created.json";
import published from "../../../fixtures/git/published.json";
import addedFile from "../../../fixtures/git/added-file.json";

const prompt = "Write a report about coastal water quality";
const composer = 'textarea[aria-label="Describe a change"]';
const conversation = '[aria-label="Session conversation"]';
const progress = '[aria-label="Response progress"] [aria-current="step"]';
const list = '[aria-label="Session list"]';
const temporary = `${list} > button[data-running]`;
const numbered = `${list} li > button[aria-label*="Session #${created.number},"]`;

/**
 * Submit the first prompt from the starter and wait for a local draft URL.
 * @returns {void} Queues the prompt and verifies the in-memory route.
 */
function startDraft() {
  cy.visit("/");
  cy.get(composer).type(prompt);
  cy.get('button[aria-label="Send (Enter)"]').click();
  cy.location("search").should("match", /^\?draft=[\da-f-]+$/);
  cy.get(conversation).should("contain.text", prompt);
}

/**
 * Leave a running conversation, let its title arrive, then resume it from the sidebar.
 * @returns {void} Checks progress, the exact draft URL and a single generation turn.
 */
export function resumeTemporaryDraft() {
  const naming = Promise.withResolvers();
  const generation = Promise.withResolvers();
  mockChat(clarification, {
    titleReady: naming.promise,
    replyReady: generation.promise,
  });
  startDraft();
  cy.location("search").then((search) => {
    cy.get(temporary)
      .should("contain.text", prompt)
      .and("contain.text", "Running");
    cy.get(progress).should("contain.text", "Generate content");
    cy.get('button[aria-label="New session"]').click();
    cy.location("search").should("eq", "");
    cy.get(composer).should("have.value", "");
    cy.get(temporary).should("not.have.attr", "aria-current");
    cy.then(() => naming.resolve());
    cy.get(temporary)
      .should("contain.text", title.message)
      .and("not.contain.text", prompt)
      .and("contain.text", "Running");
    cy.get(temporary).click();
    cy.location("search").should("eq", search);
    cy.get(temporary).should("have.attr", "aria-current", "page");
    cy.get(conversation).should("contain.text", prompt);
    cy.get(progress).should("contain.text", "Generate content");
    cy.then(() => generation.resolve());
    cy.get(conversation).should("contain.text", clarification.message);
    cy.get(temporary).should("not.contain.text", "Running");
    cy.get("@generate.all").should((requests) => {
      expect(requests).to.have.length(2);
      const turns = requests.filter(({ request }) => request.body.stream);
      expect(turns).to.have.length(1);
      expect(turns[0].request.body.prompt).to.include(prompt);
    });
  });
}

/**
 * Hold the file commit until the pending row has been checked. Return the
 * confirmed commit on subsequent detail and changed-file reads.
 * @param {Promise<void>} ready - Resolves when the test allows publication.
 * @returns {void} Registers the broker responses for one new draft.
 */
function mockPublication(ready) {
  let session;
  mockSessionCreation((req, draft) => {
    session = draft;
    req.reply({ body: draft });
  });
  cy.intercept("POST", "/api/git/publish", async (req) => {
    expect(req.body.target_branch).to.equal(session.head_branch);
    expect(req.body.files).to.deep.equal(reply.draft.files);
    await ready;
    session.head_sha = published.commit_sha;
    session.changed_files = published.files_committed.length;
    req.reply({
      body: {
        ...published,
        pr_number: session.number,
        branch: session.head_branch,
      },
    });
  }).as("publish");
  cy.intercept("GET", `/api/git/pulls/${created.number}/files`, {
    body: {
      files: published.files_committed.map(({ path }) => ({
        ...addedFile,
        filename: path,
      })),
    },
  });
}

/**
 * Follow a generated file through publication and promotion to a numbered PR.
 * @returns {void} Checks the activity badges and the single saved sidebar entry.
 */
export function publishTemporaryDraft() {
  const commit = Promise.withResolvers();
  mockChat(reply);
  mockPublication(commit.promise);
  startDraft();
  cy.wait("@draftDetails");
  cy.get(progress).should("contain.text", "Create draft");
  cy.get(temporary)
    .should("have.length", 1)
    .and("contain.text", title.message)
    .and("contain.text", "Running")
    .and("contain.text", "Unsaved files");
  cy.get(numbered).should("not.exist");
  cy.then(() => commit.resolve());
  cy.wait("@publish");
  cy.location("pathname").should("eq", `/${created.number}`);
  cy.location("search").should("eq", "");
  cy.get(temporary).should("not.exist");
  cy.get(numbered)
    .should("have.length", 1)
    .and("contain.text", title.message)
    .and("not.contain.text", "Running")
    .and("not.contain.text", "Unsaved files")
    .and("have.attr", "aria-current", "page");
  cy.get(conversation)
    .should("contain.text", prompt)
    .and("contain.text", `Saved 1 file to session #${created.number}.`);
  cy.get("@createSession.all").should("have.length", 1);
  cy.get("@publish.all").should("have.length", 1);
}

/**
 * Reload a real temporary link after a clarification with no saved files.
 * @returns {void} Checks that a fresh composer replaces the stale draft.
 */
export function reloadTemporaryDraft() {
  mockChat(clarification);
  startDraft();
  cy.get(conversation).should("contain.text", clarification.message);
  cy.get(temporary).should("contain.text", title.message);
  cy.reload();
  cy.location("pathname").should("eq", "/");
  cy.location("search").should("eq", "");
  cy.get(composer).should("be.visible").and("be.enabled").and("have.value", "");
  cy.get(temporary).should("not.exist");
  cy.get(conversation).should("not.exist");
  cy.get("@generate.all").should("have.length", 2);
}
