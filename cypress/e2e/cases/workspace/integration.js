import { hostMessage } from "../../../fixtures/luigi.js";
import { mockFiles, visitSession } from "../../../support/files.js";
import { mockChat } from "../../../support/chat.js";
import {
  mockBranch,
  send,
  saved,
  composer,
} from "../../../support/publishing.js";
import { source } from "../../../support/editor.js";
import { session, added, contents } from "../../../fixtures/git/changes.js";
import { unavailableDiff } from "../../../fixtures/git/diff.js";
import { alice, bob, providers } from "../../../fixtures/git/workspace.js";
import draft from "../../../fixtures/chat/draft.json";
import clarification from "../../../fixtures/chat/clarification.json";

const account = 'button[aria-controls="account-panel"]';
const summary = '[aria-label="Current session summary"]';
const rows = '[aria-label="Session list"] li > button[aria-label]';
const review = 'header button[aria-label="Submit for review"]';
const actions = 'button[aria-label="More file actions"]';

/** Deliver host messages to the installed Luigi client through its browser interface. */
function context(user, darkMode = "light", phase = "update") {
  cy.window().then((win) => {
    win.dispatchEvent(
      new win.MessageEvent("message", {
        source: win.parent,
        origin: win.location.origin,
        data: hostMessage(user, darkMode, phase),
      }),
    );
  });
}

/** Falls back to the standalone profile and switches themes without a host response. */
export function standalone() {
  cy.visit("/");
  cy.get(account)
    .should("contain.text", "Alice")
    .and("contain.text", "alice@example.test")
    .click();
  cy.get("#account-panel").should("contain.text", "@alice");
  cy.contains("#account-panel label", "Dark").click();
  cy.get("[data-gc=dark]").should("exist");
  cy.contains("#account-panel label", "Light").click();
  cy.get("[data-gc=light]").should("exist");
  cy.press(Cypress.Keyboard.Keys.ESC);
  cy.get(account).should("have.focus");
}

/** Load the app in a same-origin frame and wait for the Luigi client handshake. */
function embedded() {
  cy.intercept("GET", "/luigi-host.html", {
    fixture: "luigi-host.html",
    headers: { "content-type": "text/html" },
  });
  cy.visit("/luigi-host.html");
  cy.get("body[data-requested=true]").should("exist");
  cy.get("iframe").its("0.contentDocument.body").then(cy.wrap).as("frame");
}

/** Handles a host that supplies context after the standalone profile appears. */
export function delayedHost() {
  embedded();
  cy.get("@frame").find(account).should("contain.text", "Alice");
  cy.get("iframe").then(([frame]) =>
    frame.contentWindow.postMessage(
      hostMessage(bob, "dark", "init"),
      frame.ownerDocument.location.origin,
    ),
  );
  cy.get("@frame").find("[data-gc=dark]").should("exist");
  cy.get("@frame").find(account).should("not.exist");
  cy.get("@frame")
    .find(rows)
    .should("have.length", 1)
    .and("contain.text", "@bob");
}

/** Falls back to the environment profile when the iframe handshake goes unanswered. */
export function absentHost() {
  embedded();
  cy.get("@frame").find(account).should("contain.text", "Alice");
}

/** Follows host and automatic system themes. */
export function hostTheme() {
  let system;
  cy.on("window:before:load", (win) => {
    const match = win.matchMedia.bind(win);
    system = match("(prefers-color-scheme: dark)");
    cy.stub(win, "matchMedia").callsFake((query) =>
      query === system.media ? system : match(query),
    );
  });
  cy.visit("/");
  context(bob, "dark", "init");
  cy.get("[data-gc=dark]").should("exist");
  cy.get(account).should("not.exist");
  cy.get(rows).should("have.length", 1).and("contain.text", "@bob");
  context(bob, "light");
  cy.get("[data-gc=light]").should("exist");
  context(bob, "auto");
  for (const matches of [true, false]) {
    cy.window().then((win) => {
      system.dispatchEvent(new win.MediaQueryListEvent("change", { matches }));
    });
    cy.get("[data-gc]").should(
      "have.attr",
      "data-gc",
      matches ? "dark" : "light",
    );
  }
}

/** Updates sidebar ownership, chat history, file drafts and write attribution after a profile change. */
export function changeAccount() {
  const path = added.filename;
  mockBranch({ existing: true, initial: { [path]: contents[path] } });
  mockChat(clarification);
  cy.visit(`/${session.number}`);
  context(alice, "light", "init");
  cy.get(review).should("be.enabled");
  send("Alice private conversation");
  cy.get("[role=log]").should("contain.text", clarification.message);
  source({ path }).type("{moveToEnd}Private");
  context(bob);
  cy.get(rows).should("have.length", 1).and("contain.text", "@bob");
  cy.get(review).should("be.disabled");
  cy.get(summary).should("contain.text", session.title);
  cy.get("[role=log]").should("not.contain.text", "Alice private conversation");
  source({ path }).should("have.value", contents[path]).type("{moveToEnd}Bob");
  cy.contains("button", "Save changes").click();
  cy.wait("@publish").then(({ request: { body } }) => {
    expect(body.author).to.deep.equal({
      name: bob.name,
      email: bob.email,
      username: bob.preferred_username,
    });
    expect(body.files).to.deep.equal({ [path]: contents[path] + "Bob" });
  });
  cy.contains("button", "Saved").should("be.disabled");
  context(alice);
  cy.get("[role=log]").should("contain.text", "Alice private conversation");
  source({ path }).should("have.value", contents[path] + "Private");
  cy.get(`button[aria-label="Close ${path}"]`).click();
  cy.contains("dialog button", "Discard").click();
}

/** Prevents another account from opening an in-memory temporary draft. */
export function scopedDraft() {
  mockChat(clarification);
  cy.visit("/");
  context(alice, "light", "init");
  send("Only for Alice");
  cy.get("[role=log]").should("contain.text", clarification.message);
  cy.location("search").should("contain", "?draft=");
  context(bob);
  cy.location("search").should("eq", "");
  cy.get(composer).should("have.value", "");
  cy.get('[aria-label="Session list"] > button[data-running]').should(
    "not.exist",
  );
  cy.get("[role=log]").should("not.exist");
  context(alice);
  cy.get('[aria-label="Session list"] > button[data-running]').click();
  cy.get("[role=log]").should("contain.text", "Only for Alice");
  context(bob);
  cy.location("search").should("eq", "");
}

/** Checks GitHub, GitLab and Forgejo destinations without navigating offsite. */
export function providerLinks() {
  for (const { pr, repo, fileRoute, diffRoute } of providers) {
    cy.intercept({ method: "GET", pathname: "/api/git/repo" }, { body: repo });
    mockFiles({ pr, entries: [added] });
    cy.intercept(
      { method: "GET", pathname: `/api/git/pulls/${pr.number}/diff` },
      { body: unavailableDiff },
    ).as("diff");
    visitSession();
    cy.get(`${summary} a`).should("have.attr", "href", pr.html_url);
    cy.get(`header a[aria-label="Session #${pr.number}"]`).should(
      "have.attr",
      "href",
      pr.html_url,
    );
    source({ path: added.filename }).should("be.visible");
    cy.get(actions).click();
    cy.get("#file-actions-menu a").should(
      "have.attr",
      "href",
      `${repo.html_url}/${fileRoute}/${pr.head_sha}/${added.filename}`,
    );
    cy.contains("#file-actions-menu button", "View changes").click();
    cy.wait("@diff");
    cy.get(actions).click();
    cy.get("#file-actions-menu a").should(
      "have.attr",
      "href",
      `${pr.html_url}/${diffRoute}`,
    );
  }
}

/** Hides mismatched external PR links while keeping the in-app route available. */
export function mismatchLink() {
  mockBranch({
    existing: true,
    pr: { ...session, html_url: "https://github.com/other/catalog/pull/45" },
  });
  mockChat(draft);
  visitSession();
  cy.get(summary).should("exist").find("a").should("not.exist");
  send();
  cy.get(saved).should("contain.text", "Draft saved");
  cy.get(`${saved} a`)
    .should("have.length", 1)
    .and("have.attr", "href", `/${session.number}`);
}
