import { mockChat, mockChatStream } from "../../../support/chat.js";
import { mockBranch, send, saved, card } from "../../../support/publishing.js";
import { visitSession, mockFiles } from "../../../support/files.js";
import {
  unavailable,
  rejected,
  simulated,
  reply,
  nestedPath,
} from "../../../fixtures/chat/publishing.js";
import draft from "../../../fixtures/chat/draft.json";
import { session } from "../../../fixtures/git/changes.js";
import { editorBlob } from "../../../fixtures/git/editor.js";

const alert = '[aria-label="Session chat"] [role=alert]';

/** Retry only the save, leaving the generation count unchanged. */
function retry() {
  cy.get(saved).should("not.exist");
  cy.contains("button", "Retry saving draft").click();
  cy.get(saved).should("contain.text", "Draft saved");
  cy.get("@createSession.all").should("have.length", 1);
  cy.get("@generate.all").should("have.length", 2);
}

/** Recovers the created draft by its branch after losing the creation response. */
export function reconcileCreation() {
  mockBranch({ create: () => unavailable });
  mockChat(draft);
  cy.visit("/");
  send();
  cy.get(card).should("contain.text", "Files not saved");
  cy.get("@publish.all").should("have.length", 0);
  retry();
  cy.get("@lookup.all").should("have.length.at.least", 2);
  cy.get("@publish.all").should("have.length", 1);
}

/** Reconciles an uncertain commit only when every file matches without writing twice. */
export function reconcileCommit() {
  const files = { ...draft.draft.files, [nestedPath]: "Measurements" };
  let mismatch = true;
  mockBranch({
    publish: (body, branch) => {
      branch.commit(body.files);
      return unavailable;
    },
    read: (path) => {
      if (mismatch && path === nestedPath)
        return { body: editorBlob({ path, text: files[path] + " " }) };
    },
  });
  mockChat(reply(files));
  cy.visit("/");
  send();
  cy.get(card).should("contain.text", "Save unconfirmed");
  cy.then(() => {
    mismatch = false;
  });
  retry();
  cy.get("@revision.all").should((reads) => {
    for (const path of Object.keys(files))
      expect(
        reads.filter(({ request }) => request.query.path === path),
      ).to.have.length.at.least(2);
  });
  cy.get("@publish.all").should("have.length", 1);
}

/** Retries a rejected write on the original branch without regenerating. */
export function retryWrite() {
  let first = true;
  mockBranch({
    publish: () => {
      if (first) {
        first = false;
        return rejected;
      }
    },
  });
  mockChat(draft);
  cy.visit("/");
  send();
  cy.get(card).should("contain.text", "Files not saved");
  retry();
  cy.get("@publish.all").should((requests) => {
    expect(requests).to.have.length(2);
    expect(requests[1].request.body).to.deep.equal(requests[0].request.body);
  });
}

/** Rejects an empty draft before contacting the broker. */
export function rejectEmptyDraft() {
  mockChat(reply({}));
  cy.visit("/");
  send();
  cy.get(alert).should("contain.text", "no files");
  cy.get(saved).should("not.exist");
}

/** Rejects absolute paths, traversal and empty or backslash-separated components. */
export function rejectPaths() {
  for (const path of ["/coast.md", "../coast.md", "a/./b", "a//b", "a\\b"]) {
    mockChat(reply({ [path]: "Unsafe" }));
    cy.visit("/");
    send();
    cy.get(alert).should("contain.text", "repository-relative file path");
    cy.get(saved).should("not.exist");
  }
}

/** Never reports a simulated broker write as saved. */
export function rejectSimulation() {
  mockBranch({ existing: true, publish: () => simulated });
  mockChat(draft);
  visitSession();
  send();
  cy.get(alert).should("contain.text", "simulated this write");
  cy.get(card)
    .should("contain.text", "Files not saved")
    .and("not.contain.text", "Saved");
  cy.get(saved).should("not.exist");
}

/** Rejects a different PR number or an unverified commit SHA. */
export function rejectConfirmation() {
  for (const mismatch of [
    { pr_number: session.number + 1 },
    { commit_sha: "unknown-commit" },
  ]) {
    mockBranch({
      existing: true,
      publish: () => ({
        body: {
          pr_number: session.number,
          branch: session.head_branch,
          commit_sha: "unverified",
          ...mismatch,
        },
      }),
    });
    mockChat(draft);
    visitSession();
    send();
    cy.get(card).should("contain.text", "Save unconfirmed");
    cy.get(alert).should("contain.text", "could not confirm");
    cy.get(saved).should("not.exist");
  }
}

/** Keeps interrupted file output distinct from saved files. */
export function stopFiles() {
  const stream = mockChatStream();
  mockFiles({ entries: [] });
  visitSession();
  send();
  stream.request();
  stream.text(JSON.stringify(draft));
  cy.get(card).should("contain.text", "Generating files");
  cy.contains("button", "Stop").click();
  stream.aborted();
  cy.get(card)
    .should("contain.text", "Generation stopped")
    .and("not.contain.text", "Saved");
  cy.get(saved).should("not.exist");
}
