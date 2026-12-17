import { mockFiles, visitSession } from "../../../support/files.js";
import { mockChat, mockChatStream } from "../../../support/chat.js";
import { mockConfig } from "../../../support/config.js";
import { send } from "../../../support/publishing.js";
import clarification from "../../../fixtures/chat/clarification.json";
import {
  cataloguePreset,
  storyPreset,
} from "../../../fixtures/chat/composer.js";
import { session, renamed, contents } from "../../../fixtures/git/changes.js";
import { source } from "../../../support/editor.js";
import { other } from "../../../fixtures/git/tabs.js";
import repository from "../../../fixtures/git/repository.json";

const welcome = 'section[aria-label="Current session summary"]';
const log = '[aria-label="Session conversation"]';
const question = "Explain the coastal readings";

/** Shows the PR summary and replaces it with the actual conversation. */
export function showWelcome() {
  mockFiles({ entries: [] });
  mockChat(clarification);
  visitSession();
  cy.get(welcome)
    .should("contain.text", session.title)
    .and("contain.text", `#${session.number}`)
    .and("contain.text", repository.repo)
    .and("contain.text", session.head_branch)
    .and("contain.text", "0 changed files");
  cy.contains(`${welcome} a`, "View in repository").should(
    "have.attr",
    "href",
    session.html_url,
  );
  cy.contains(`${welcome} button`, "View PR changes").click();
  cy.get("#drawer-changes").should("be.visible");
  send(question);
  cy.get(log).should("contain.text", clarification.message);
  cy.get(welcome).should("not.exist");
}

/** Retains turns through metadata refresh and navigation while isolating another session. */
export function preserveConversation() {
  cy.clock(Date.now(), ["setInterval", "clearInterval"]);
  mockFiles({ pr: other, entries: [] });
  mockFiles({ entries: [] });
  mockChat(clarification);
  visitSession();
  send(question);
  cy.wait("@generate");
  cy.get(log).should("contain.text", clarification.message);
  cy.tick(30000);
  cy.get("@details.all").should("have.length.at.least", 2);
  cy.get(log).should("contain.text", question);
  cy.contains('[aria-label="Session list"] button', other.title).click();
  cy.get(welcome).should("contain.text", other.title);
  cy.get(log).should("not.contain.text", question);
  send("Explain this second session");
  cy.wait("@generate").its("request.body.history").should("deep.equal", []);
  cy.contains('[aria-label="Session list"] button', session.title).click();
  cy.get(log)
    .should("contain.text", question)
    .and("not.contain.text", "Explain this second session");
  send("Tell me more");
  cy.wait("@generate")
    .its("request.body.history")
    .should("deep.equal", [
      { role: "user", content: question },
      { role: "assistant", content: clarification.message },
    ]);
}

/** Starts fresh after reload and excludes the welcome card from model history. */
export function reloadConversation() {
  mockFiles({ entries: [] });
  mockChat(clarification);
  visitSession();
  send(question);
  cy.wait("@generate");
  cy.get(log).should("contain.text", clarification.message);
  cy.reload();
  cy.get(welcome).should("contain.text", session.title);
  cy.get(log).should("not.contain.text", question);
  send("Start again");
  cy.wait("@generate").its("request.body.history").should("deep.equal", []);
}

/** Starts with clean history when the deployment changes repository or preset. */
export function deploymentHistory() {
  // Both presets exclude CSV from chat context. Reopen the same path and PR
  // number so a leaked editor buffer would be visible independently of history.
  const file = { path: renamed.filename };
  mockFiles({ entries: [renamed] });
  mockChat(clarification);
  for (const [repo, preset] of [
    [repository.repo, cataloguePreset],
    ["example/other", cataloguePreset],
    ["example/other", storyPreset],
  ]) {
    mockConfig({ preset }, undefined, { gitBroker: { repo } });
    cy.intercept(
      { method: "GET", pathname: "/api/git/repo" },
      { body: { ...repository, repo, html_url: `https://github.com/${repo}` } },
    );
    visitSession();
    cy.wait("@details").its("request.query.repo").should("equal", repo);
    cy.get(welcome).should("contain.text", repo);
    source(file).should("have.value", contents[file.path]);
    send(question);
    cy.wait("@generate")
      .its("request.body")
      .should("deep.include", { profile: preset.profile, history: [] });
    cy.get('[aria-label="Response progress"]').should("not.exist");
    if (preset === cataloguePreset) {
      source(file).type("{moveToEnd}private");
      source(file).should("have.value", contents[file.path] + "private");
    }
  }
}

/** Checks the cancelable event without triggering a native browser dialog. */
function expectWarning(blocked) {
  cy.window().then((win) => {
    const event = new win.Event("beforeunload", { cancelable: true });
    win.dispatchEvent(event);
    expect(event.defaultPrevented).to.equal(blocked);
  });
}

/** Follows streaming output until the reader scrolls up and warns only during unfinished work. */
export function scrollConversation() {
  const stream = mockChatStream();
  mockFiles({ entries: [] });
  visitSession();
  expectWarning(false);
  send(question);
  stream.request();
  expectWarning(true);
  const text = "Ocean observations\n\n".repeat(30);
  stream.text(text + "First section");
  cy.get(log)
    .should("contain.text", "First section")
    .should(([el]) => {
      expect(el.scrollTop).to.be.greaterThan(0);
      expect(el.scrollHeight - el.clientHeight - el.scrollTop).to.be.lessThan(
        2,
      );
    });
  cy.get(log).scrollTo("top");
  cy.get(log).trigger("scroll");
  stream.text("\n\n" + text + "Last section");
  cy.get(log)
    .should("contain.text", "Last section")
    .and("have.prop", "scrollTop", 0);
  stream.finish(clarification);
  cy.contains("button", "Stop").should("not.exist");
  expectWarning(false);
}
