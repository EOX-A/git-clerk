import { mockChat } from "../../../support/chat.js";
import { mockConfig } from "../../../support/config.js";
import { mockFiles, visitSession } from "../../../support/files.js";
import { openTree, row } from "../../../support/tree.js";
import {
  added,
  modified,
  renamed,
  removed,
  contents,
  savedText,
  session,
} from "../../../fixtures/git/changes.js";
import { readme, readmeText, root } from "../../../fixtures/git/tree.js";
import {
  edit,
  extraFile,
  localCoast,
  localSurvey,
  narrative,
  story,
} from "../../../fixtures/chat/editor.js";
import clarification from "../../../fixtures/chat/clarification.json";

const coast = `textarea[aria-label="Source for ${added.filename}"]`;
const survey = `textarea[aria-label="Source for ${modified.filename}"]`;
const conversation = '[aria-label="Session conversation"]';

/**
 * Send through the composer and inspect the file context attached to history.
 * @param {string} prompt - Chat request.
 * @param {object} expected - Expected snapshot, including the active path.
 * @param {string} [markdown] - Raw input for the storytelling preset.
 * @returns {void} Checks that editor contents stay out of the short prompt.
 */
function send(prompt, expected, markdown) {
  cy.get('textarea[aria-label="Describe a change"]').type(prompt);
  cy.get('button[aria-label="Send (Enter)"]').click();
  cy.wait("@generate").then(({ request }) => {
    expect(request.headers["x-git-session-branch"]).to.equal(
      session.head_branch,
    );
    expect(request.body.prompt.endsWith(prompt)).to.equal(true);
    expect(request.body.prompt).not.to.include("Current draft");
    const snapshot = request.body.history.at(-1).content.split("\n")[1];
    expect(JSON.parse(snapshot)).to.deep.equal(expected);
    expect(request.body.markdown).to.equal(markdown);
  });
}

/**
 * Verify local text wins over the PR snapshot and manual save is the first write.
 * @returns {void} Checks Undo, Redo and the actual committed text.
 */
export function editUnsavedText() {
  mockFiles({ entries: [added], allowSave: true });
  mockChat(edit);
  visitSession();
  cy.get(coast).type("{end}!");
  send("Add another reading", {
    active_file: added.filename,
    unsaved_files: [added.filename],
    files: { [added.filename]: localCoast },
  });
  cy.get(coast).should("have.value", savedText);
  cy.contains(conversation, "Review the unsaved changes").should("be.visible");
  cy.get('button[aria-label="Undo edit"]').click();
  cy.get(coast).should("have.value", localCoast);
  cy.get('button[aria-label="Redo edit"]').click();
  cy.get(coast).should("have.value", savedText);
  cy.get("@save.all").should("have.length", 0);
  cy.contains("button", "Save changes").click();
  cy.wait("@save")
    .its("request.body.files")
    .should("deep.equal", { [added.filename]: savedText });
  cy.wait("@changes");
  cy.get("@save.all").should("have.length", 1);
}

/**
 * Open a file outside the PR and outside the story filename template.
 * @returns {void} Checks the active document overrides the PR story and keeps its path.
 */
export function editRepositoryStory() {
  cy.viewport(1600, 900);
  mockConfig({ preset: narrative });
  mockFiles({ entries: [added, renamed, removed], emptyTree: false });
  cy.intercept({ method: "GET", pathname: "/api/git/tree" }, { body: root });
  cy.intercept(
    {
      method: "GET",
      pathname: "/api/git/file",
      query: { path: readme.path, ref: session.head_sha },
    },
    { body: readme },
  );
  mockChat(story);
  openTree();
  row(readme.path).click();
  const editor = `textarea[aria-label="Source for ${readme.path}"]`;
  cy.get(editor).should("have.value", readmeText);
  const context = {
    active_file: readme.path,
    files: {
      [added.filename]: contents[added.filename],
      [readme.path]: readmeText,
    },
  };
  send("Add a section", context, readmeText);
  cy.get(editor).should("have.value", story.markdown);
  cy.get('button[aria-label="Undo edit"]').should("be.enabled");
  send(
    "Check the result",
    {
      ...context,
      unsaved_files: [readme.path],
      files: { ...context.files, [readme.path]: story.markdown },
    },
    story.markdown,
  );
  cy.get(editor).should("have.value", story.markdown);
}

/**
 * Keep separate local files in context without publishing the response.
 * @returns {void} Checks that unmentioned files stay untouched and new paths are previewed.
 */
export function preserveOtherDrafts() {
  mockFiles({ entries: [added, modified] });
  mockChat(extraFile);
  visitSession();
  cy.get(coast).type("{end}!");
  cy.get(`[role="tab"][title="${modified.filename}"]`).click();
  cy.get(survey).type("{end}?");
  send("Update this file", {
    active_file: modified.filename,
    unsaved_files: [added.filename, modified.filename],
    files: { [added.filename]: localCoast, [modified.filename]: localSurvey },
  });
  cy.get(survey).should("have.value", extraFile.draft.files[modified.filename]);
  cy.contains(conversation, "Preview only").should("exist");
  cy.get('[role="tab"][title="new.md"]').should("not.exist");
  cy.get(`[role="tab"][title="${added.filename}"]`).click();
  cy.get(coast).should("have.value", localCoast);
}

/**
 * Ask a question while the editor is empty after a manual deletion.
 * @returns {void} Verifies an empty draft stays empty without falling back to Git.
 */
export function clarifyLocalEdit() {
  mockFiles({ entries: [added] });
  mockChat(clarification);
  visitSession();
  cy.get(coast).clear();
  send("Which coast?", {
    active_file: added.filename,
    unsaved_files: [added.filename],
    files: { [added.filename]: "" },
  });
  cy.contains(conversation, clarification.message).should("be.visible");
  cy.get(coast).should("have.value", "");
  cy.get('button[aria-label="Undo edit"]').click();
  cy.get(coast).should("have.value", contents[added.filename]);
  send("What about now?", {
    active_file: added.filename,
    files: { [added.filename]: contents[added.filename] },
  });
}

/**
 * Follow up on an existing PR without any unsaved input.
 * @returns {void} Confirms ordinary updates still publish to the current branch.
 */
export function publishCleanEdit() {
  mockFiles({ entries: [added], allowSave: true });
  mockChat(edit);
  visitSession();
  cy.get(coast).should("have.value", contents[added.filename]);
  send("Update the PR", {
    active_file: added.filename,
    files: { [added.filename]: contents[added.filename] },
  });
  cy.wait("@save")
    .its("request.body.files")
    .should("deep.equal", { [added.filename]: savedText });
  cy.get(coast).should("have.value", savedText);
  cy.get("@save.all").should("have.length", 1);
}
