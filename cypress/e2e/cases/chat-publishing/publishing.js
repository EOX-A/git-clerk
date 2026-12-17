import { mockConfig } from "../../../support/config.js";
import {
  mockBranch,
  send,
  card,
  saved,
  composer,
} from "../../../support/publishing.js";
import { mockChat } from "../../../support/chat.js";
import { visitSession } from "../../../support/files.js";
import {
  source,
  inside,
  mockNarrativePreview,
} from "../../../support/editor.js";
import {
  author,
  nestedPath,
  reply,
} from "../../../fixtures/chat/publishing.js";
import { storyPreset } from "../../../fixtures/chat/composer.js";
import { story } from "../../../fixtures/chat/generation.js";
import draft from "../../../fixtures/chat/draft.json";
import title from "../../../fixtures/chat/title.json";
import created from "../../../fixtures/git/session-created.json";
import { schemas } from "../../../fixtures/git/editor.js";
import {
  session,
  added,
  modified,
  contents,
} from "../../../fixtures/git/changes.js";

const progress = '[aria-label="Response progress"]';
const tabs = '[aria-label="Open files"] [role="tab"]';

/** Creates one attributed draft with complete files and confirms the session and provider links. */
export function createDraft() {
  const generation = Promise.withResolvers();
  const committing = Promise.withResolvers();
  const files = { ...draft.draft.files, [nestedPath]: "High tide 🌊\n" };
  mockConfig({
    publishing: {
      prTitle: "Survey by <username> — <title>",
      prBody: "Review the coast.",
    },
  });
  mockChat(reply(files), { replyReady: generation.promise });
  mockBranch({ publish: () => committing.promise });
  cy.viewport(1600, 900);
  cy.visit("/");
  send();
  cy.get(progress)
    .should("contain.text", "Generate content")
    .and("contain.text", "Prepare files")
    .and("contain.text", "Create draft");
  cy.get(`${progress} [aria-current=step]`).should(
    "contain.text",
    "Generate content",
  );
  cy.then(() => generation.resolve());
  cy.wait("@createSession").then(({ request: { body } }) => {
    expect(body).to.include({
      title: `Survey by alice — ${title.message}`,
      draft: true,
      base_branch: "main",
    });
    expect(body.body)
      .to.include("Review the coast.")
      .and.include("Created on behalf of Alice (alice)");
    for (const path of Object.keys(files)) expect(body.body).to.include(path);
  });
  cy.get(`${progress} [aria-current=step]`).should(
    "contain.text",
    "Create draft",
  );
  cy.get(card)
    .should("contain.text", "Saving files")
    .and("not.contain.text", "Saved");
  cy.get(saved).should("not.exist");
  cy.get(`${tabs}[title="${nestedPath}"]`).should(
    "have.attr",
    "aria-selected",
    "true",
  );

  cy.then(() => committing.resolve());
  cy.wait("@publish").then(({ request: { body } }) => {
    expect(body.files).to.deep.equal(files);
    expect(body.author).to.deep.equal(author);
  });
  cy.location("pathname").should("eq", `/${created.number}`);
  cy.get(
    `[aria-label="Session list"] [aria-label*="Session #${created.number},"]`,
  )
    .should("have.length", 1)
    .and("have.attr", "aria-current", "page");
  cy.get(saved)
    .should("contain.text", "Draft saved")
    .and("contain.text", title.message);
  cy.get(`${saved} a[target=_blank]`).should(
    "have.attr",
    "href",
    created.html_url,
  );
  cy.get(`${tabs}[aria-selected=true]`).should(
    "have.attr",
    "title",
    nestedPath,
  );
  cy.get(`button[aria-label="Open file ${added.filename}"]`).click();
  source({ path: added.filename }).should("have.value", files[added.filename]);
  cy.get("@createSession.all").should("have.length", 1);
  cy.get("@publish.all").should("have.length", 1);
}

/** Keeps the narrative preview and filename through manual creation and a follow-up update. */
export function publishNarrative() {
  mockConfig(
    { preset: storyPreset, publishing: { automatic: false } },
    schemas,
  );
  mockNarrativePreview();
  mockBranch();
  const update = story.markdown + "\n\nUpdated.";
  mockChat([story, { markdown: update }]);
  cy.viewport(1600, 900);
  cy.visit("/");
  send();
  cy.contains("button", "Create draft").should("be.enabled");
  cy.get(card)
    .should("contain.text", "Generated files")
    .and("not.contain.text", "Saved");
  inside("textarea").should("have.value", story.markdown);
  cy.get("@createSession.all").should("have.length", 0);
  cy.get(tabs)
    .invoke("attr", "title")
    .then((path) => {
      expect(path).to.match(/^stories\/.+\.md$/);
      cy.contains("button", "Create draft").click();
      cy.wait("@publish")
        .its("request.body.files")
        .should("deep.equal", { [path]: story.markdown });
      cy.get(saved).should("exist");
      inside("textarea").should("have.value", story.markdown);
      send("Add an update");
      cy.contains("button", "Update draft").should("be.enabled");
      cy.get("@publish.all").should("have.length", 1);
      cy.contains("button", "Update draft").click();
      cy.wait("@publish")
        .its("request.body.files")
        .should("deep.equal", { [path]: update });
      cy.get(saved).should("have.length", 2);
      inside("textarea").should("have.value", update);
      cy.get("@createSession.all").should("have.length", 1);
    });
}

/** Leaves generated files unpublished when publishing is disabled. */
export function disablePublishing() {
  mockConfig({ publishing: { enabled: false } });
  mockChat(draft);
  cy.visit("/");
  send();
  cy.get(card)
    .should("contain.text", "Generated files")
    .and("not.contain.text", "Saved");
  cy.get(composer).should("be.enabled");
  cy.contains("button", "Create draft").should("not.exist");
  cy.get(saved).should("not.exist");
}

/** Locks the editor and removes Stop during a branch write. */
export function lockPublication() {
  const gate = Promise.withResolvers();
  mockBranch({
    existing: true,
    initial: { [added.filename]: contents[added.filename] },
    publish: () => gate.promise,
  });
  mockChat(draft);
  visitSession();
  source({ path: added.filename }).should("be.enabled");
  send();
  cy.get(card).should("contain.text", "Saving files");
  source({ path: added.filename }).closest("[inert]").should("exist");
  cy.get('form[aria-label="Session message"] button[type=submit]').should(
    "be.disabled",
  );
  cy.contains("button", /^Stop$/).should("not.exist");
  cy.then(() => gate.resolve());
  cy.get(saved).should("exist");
  source({ path: added.filename }).closest("[inert]").should("not.exist");
}

/** Sends the latest manual save and earlier turns to AI without rewriting unrelated files. */
export function followUpAfterEdit() {
  const path = added.filename;
  const original = draft.draft.files[path];
  const edited = original + "Reviewed";
  const other = contents[modified.filename];
  mockBranch({
    existing: true,
    initial: { [path]: contents[path], [modified.filename]: other },
  });
  const changes = { [path]: edited + "\nNew data" };
  mockChat([draft, reply(changes)]);
  cy.viewport(1600, 900);
  visitSession();
  const prompt = "Explain coastal water quality";
  send(prompt);
  cy.wait("@generate");
  cy.wait("@publish");
  cy.get(saved).should("exist");
  source({ path }).should("have.value", original).type("{moveToEnd}Reviewed");
  cy.contains("button", "Save changes").click();
  cy.wait("@publish")
    .its("request.body.files")
    .should("deep.equal", { [path]: edited });
  cy.contains("button", "Saved").should("be.disabled");
  send("Add the latest data");
  cy.wait("@generate").then(({ request }) => {
    expect(request.headers["x-git-session-branch"]).to.equal(
      session.head_branch,
    );
    const history = request.body.history;
    expect(history.map((item) => item.content))
      .to.include(prompt)
      .and.include(draft.message);
    expect(
      JSON.parse(history.at(-1).content.split("\n")[1]).files,
    ).to.deep.equal({ [path]: edited, [modified.filename]: other });
  });
  cy.wait("@publish").its("request.body.files").should("deep.equal", changes);
  cy.get(saved).should("have.length", 2);
  cy.location("pathname").should("eq", `/${session.number}`);
  cy.get(`${tabs}[title="${modified.filename}"]`).click();
  source({ path: modified.filename }).should("have.value", other);
}
