import { mockChat } from "../../../support/chat.js";
import { mockConfig } from "../../../support/config.js";
import { mockFiles, visitSession } from "../../../support/files.js";
import { openEditor, source, expectSaved } from "../../../support/editor.js";
import { mockOperations } from "../../../support/operations.js";
import { openTree } from "../../../support/tree.js";
import {
  cataloguePreset,
  storyPreset,
  models,
} from "../../../fixtures/chat/composer.js";
import clarification from "../../../fixtures/chat/clarification.json";
import { session } from "../../../fixtures/git/changes.js";
import { plain } from "../../../fixtures/git/editor.js";
import { readOnly, rootFile } from "../../../fixtures/git/operations.js";
import sessions from "../../../fixtures/git/sessions.json";
import media from "../../../fixtures/git/media.json";

const composer = 'textarea[aria-label="Describe a change"]';
const send = 'form[aria-label="Session message"] button[type="submit"]';
const model = 'button[aria-label^="Model: "]';
const attach = 'button[title="Attach files"]';
const remove = 'button[aria-label="Remove ocean.png"]';
const chat = '[aria-label="Session chat"]';
const prompt = "Summarize the observations";
const prefix = `${storyPreset.promptInstructions}. No Git writes.\nRequest: `;

/**
 * Open an empty PR so each turn has a single generation request and no title request.
 * @param {object} [config] - Chat preset or feature overrides.
 * @param {Promise<void>} [replyReady] - Hold the first reply for a busy-state assertion.
 * @returns {void} Opens the follow-up composer against synthetic broker data.
 */
function openChat(config = {}, replyReady) {
  mockConfig(config);
  mockChat(clarification, { replyReady });
  mockFiles({ entries: [] });
  visitSession();
  cy.get(composer).should("be.visible");
}

/**
 * Choose a configured starter suggestion and check the composer remains a draft.
 * @param {object} preset - Deployment-specific UI and output settings.
 * @returns {void} Confirms both suggestions fill the focused input without creating a session.
 */
function checkStarter(preset) {
  mockConfig({ preset, features: { attachments: true } });
  mockChat(clarification);
  cy.visit("/");
  cy.contains("h1", preset.ui.heading).should("be.visible");
  cy.get(composer).should("have.attr", "placeholder", preset.ui.placeholder);
  cy.get(attach)
    .should("be.visible")
    .and("have.attr", "aria-label", "Add Items");
  cy.get(model).should("not.exist");
  for (const suggestion of preset.ui.suggestions) {
    cy.contains("button", suggestion).should("be.enabled").click();
    cy.get(composer).should("have.value", suggestion).and("have.focus");
  }
  cy.get(send).should("be.enabled");
  cy.location("search").should("eq", "");
  cy.get("@generate.all").should("have.length", 0);
}

/**
 * Attach a small local PNG without opening a native file dialog.
 * @returns {void} Verifies the user can still remove the file.
 */
function attachImage() {
  cy.get('form[aria-label="Session message"] input[type="file"]').selectFile(
    {
      contents: Cypress.Buffer.from(media.image.content, "base64"),
      fileName: "ocean.png",
      mimeType: "image/png",
    },
    { force: true },
  );
  cy.get(remove).should("be.visible");
}

/**
 * Verify a single existing-session turn and wait for its clarification.
 * @param {string} message - Expected user portion of the formatted prompt.
 * @returns {void} Checks the submitted text, cleared composer and request count.
 */
function expectTurn(message) {
  cy.wait("@generate").then(({ request }) => {
    expect(request.body.prompt.endsWith("\nRequest: " + message)).to.equal(
      true,
    );
  });
  cy.contains(
    '[aria-label="Session conversation"]',
    clarification.message,
  ).should("be.visible");
  cy.get(composer).should("have.value", "");
  cy.get("@generate.all").should("have.length", 1);
}

/**
 * Exercise generic defaults with both optional controls off.
 * @returns {void} Checks the starter before any user input.
 */
export function showDefaultComposer() {
  cy.visit("/");
  cy.contains("h1", "What would you like to change?").should("be.visible");
  cy.get(composer).should(
    "have.attr",
    "placeholder",
    "Describe a change to your repository…",
  );
  cy.get(attach).should("not.exist");
  cy.get(model).should("not.exist");
  cy.get(send).should("be.disabled");
}

/**
 * Inspect the configured OSC starter.
 * @returns {void} Verifies the catalogue suggestions.
 */
export function suggestCatalogue() {
  checkStarter(cataloguePreset);
}

/**
 * Inspect the configured Markdown starter.
 * @returns {void} Verifies the narrative suggestions.
 */
export function suggestNarrative() {
  checkStarter(storyPreset);
}

/**
 * Try empty and whitespace-only submissions, including an attached image.
 * @returns {void} Checks Enter cannot bypass the disabled send button.
 */
export function rejectEmpty() {
  openChat({ features: { attachments: true } });
  cy.get(send).should("be.disabled");
  cy.get(composer).type("{enter}");
  cy.get(composer).should("have.value", "");
  cy.get(attach).should("be.visible");
  attachImage();
  cy.get(composer).type("   {enter}");
  cy.get(send).should("be.disabled");
  cy.get(composer).should("have.value", "   ");
  cy.get(remove).should("be.visible");
  cy.get("@generate.all").should("have.length", 0);
}

/**
 * Send two lines after an IME confirmation keystroke.
 * @returns {void} Verifies the single submitted prompt preserves only the intended newline.
 */
export function sendWithEnter() {
  openChat();
  cy.get(composer).type("  Tide{shift+enter}海");
  cy.get(composer).should("have.value", "  Tide\n海").trigger("keydown", {
    eventConstructor: "KeyboardEvent",
    key: "Enter",
    isComposing: true,
  });
  cy.get(composer).should("have.value", "  Tide\n海");
  cy.get("@generate.all").should("have.length", 0);
  cy.get(composer).type("  {enter}");
  expectTurn("Tide\n海");
}

/**
 * Select a labeled model for one turn, then return to the backend default.
 * @returns {void} Checks the model value and omission of the optional field for Auto.
 */
export function sendSelectedModel() {
  openChat({
    preset: { ...cataloguePreset, models },
    features: { modelSelector: true },
  });
  cy.get(composer).should(
    "have.attr",
    "placeholder",
    cataloguePreset.ui.followUpPlaceholder,
  );
  cy.get(attach).should("not.exist");
  cy.get(model).should("have.attr", "aria-label", "Model: Auto");
  for (const choice of [models[1], models[0]]) {
    cy.get(model).click();
    cy.contains('#chat-options [role="option"]', choice.label).click();
    cy.get("#chat-options").should("not.exist");
    cy.get(model).should("have.attr", "aria-label", `Model: ${choice.label}`);
    cy.get(composer).type(prompt);
    cy.get(send).click();
    cy.wait("@generate").then(({ request }) => {
      expect(request.body).to.include({
        profile: cataloguePreset.profile,
        project_id: cataloguePreset.projectId,
      });
      if (choice.value) expect(request.body.model).to.equal(choice.value);
      else expect(request.body).not.to.have.property("model");
    });
    cy.get(composer).should("have.value", "");
    cy.get(send).should("have.attr", "title", "Type a message to send");
  }
  cy.get("@generate.all").should("have.length", 2);
}

/**
 * Exceed the formatted limit by one code point, then correct the rejected message.
 * @param {string} accepted - Largest permitted message for this case.
 * @returns {void} Checks rejection retains the draft and the corrected request has the exact payload.
 */
function checkLimit(accepted) {
  openChat({ preset: storyPreset, features: { attachments: true } });
  cy.get(composer).should(
    "have.attr",
    "placeholder",
    storyPreset.ui.followUpPlaceholder,
  );
  attachImage();
  const rejected = accepted + "x";
  // Populate long input in one event instead of simulating a thousand keystrokes.
  cy.get(composer).invoke("val", rejected).trigger("input");
  cy.get(send).click();
  cy.contains('[role="alert"]', "1000 characters total")
    .should("be.visible")
    .and("contain.text", "400 characters");
  cy.get(composer).should("have.value", rejected);
  cy.get("@generate.all").should("have.length", 0);
  cy.get(remove).scrollIntoView();
  cy.get(remove).should("be.visible").click();
  cy.get(composer).type("{moveToEnd}{backspace}");
  cy.get(composer).should("have.value", accepted);
  cy.get(send).click();
  cy.wait("@generate")
    .its("request.body.prompt")
    .should("eq", prefix + accepted);
  cy.contains('[role="alert"]', "1000 characters total").should("not.exist");
  cy.get(composer).should("have.value", "");
  cy.get("@generate.all").should("have.length", 1);
}

/**
 * Count Unicode code points including the configured instructions.
 * @returns {void} Verifies a two-unit emoji counts as a single character.
 */
export function limitPromptText() {
  checkLimit("🌊" + "a".repeat(400 - prefix.length - 1));
}

/**
 * Exclude URL content only from the short limit.
 * @returns {void} Verifies the URL still contributes to the full formatted length.
 */
export function limitPromptTotal() {
  checkLimit("Review https://example.org/".padEnd(1000 - prefix.length, "a"));
}

/**
 * Submit consecutive Enter keys and try sending the next message while the first is pending.
 * @returns {void} Checks one request and the retained follow-up after generation.
 */
export function preventRepeatSend() {
  const reply = Promise.withResolvers();
  openChat({}, reply.promise);
  cy.get(composer).type(prompt + "{enter}{enter}");
  cy.get(send).should("have.attr", "title", "Wait for the reply");
  cy.get(composer).type("Add a chart{enter}");
  cy.get(send).should("be.disabled");
  cy.get(composer).should("have.value", "Add a chart");
  cy.then(() => reply.resolve());
  cy.wait("@generate").its("request.body.prompt").should("include", prompt);
  cy.get(send).should("be.enabled");
  cy.get(composer).should("have.value", "Add a chart");
  cy.get("@generate.all").should("have.length", 1);
}

/**
 * Try the starter and an open session in a repository without push access.
 * @returns {void} Verifies both entry points prevent generation.
 */
export function blockReadOnly() {
  mockConfig({ preset: cataloguePreset });
  mockChat(clarification);
  cy.intercept(
    { method: "GET", pathname: "/api/git/repo" },
    { body: readOnly },
  );
  mockFiles({ entries: [] });
  cy.visit("/");
  cy.contains('[role="status"]', "This repository is read-only").should(
    "be.visible",
  );
  cy.contains("button", cataloguePreset.ui.suggestions[0]).should(
    "be.disabled",
  );
  cy.get(composer).type(prompt + "{enter}");
  cy.get(send).should("be.disabled");
  cy.get(composer).should("have.value", prompt);
  cy.contains('[aria-label="Session list"] button', session.title).click();
  cy.wait("@changes");
  cy.contains(chat, `Session #${session.number} is read-only.`).should(
    "be.visible",
  );
  cy.get(composer).should("not.exist");
  cy.get("@generate.all").should("have.length", 0);
}

/**
 * Open a closed PR in a writable repository.
 * @returns {void} Verifies closed sessions cannot start a chat turn.
 */
export function blockClosedSession() {
  const closed = sessions.pull_requests.find(
    (pr) => pr.state === "closed" && !pr.merged,
  );
  mockChat(clarification);
  mockFiles({ pr: closed, entries: [] });
  visitSession(closed.number);
  cy.contains(chat, `Session #${closed.number} is closed.`).should(
    "be.visible",
  );
  cy.get(composer).should("not.exist");
  cy.get("@generate.all").should("have.length", 0);
}

/**
 * Press Enter while the active Git write prevents generation.
 * @param {string} reason - Status shown during the write.
 * @returns {void} Checks the pending prompt remains intact.
 */
function expectBlocked(reason) {
  cy.contains(`${chat} [role="status"]`, reason).should("be.visible");
  cy.get(send).should("be.disabled").and("have.attr", "title", reason);
  cy.get(composer).type("{enter}");
  cy.get(composer).should("have.value", prompt);
  cy.get("@generate.all").should("have.length", 0);
}

/**
 * Hold the manual save until chat has refused the pending prompt.
 * @returns {void} Confirms the same message can be sent after the save finishes.
 */
export function blockDuringSave() {
  const release = Promise.withResolvers();
  mockChat(clarification);
  openEditor([plain], {
    edit: { path: plain.path, text: plain.text + "!" },
    release: release.promise,
  });
  source(plain).type("{moveToEnd}!");
  cy.get(composer).type(prompt);
  cy.contains("button", "Save changes").click();
  cy.get("@preflight.all").should("have.length", 1);
  expectBlocked(
    "Wait for the file to finish saving before asking for another change.",
  );
  cy.then(() => release.resolve());
  expectSaved();
  cy.get(send).should("be.enabled");
  cy.get(composer).type("{enter}");
  expectTurn(prompt);
}

/**
 * Hold a tree creation until the composer has checked its operation lock.
 * @returns {void} Confirms generation can resume with the newly created file selected.
 */
export function blockDuringCreation() {
  const release = Promise.withResolvers();
  mockChat(clarification);
  mockOperations({ destination: rootFile, release: release.promise });
  openTree();
  cy.wait("@directory");
  cy.get(composer).type(prompt);
  cy.get('button[aria-label="New file in repository root"]').click();
  cy.get('#drawer-files input[aria-label="New file name"]').type(
    rootFile.path + "{enter}",
  );
  cy.wait("@branchFile");
  expectBlocked(
    "Wait for the file operation to finish before asking for another change.",
  );
  cy.then(() => release.resolve());
  cy.wait(["@publish", "@changes"]);
  source(rootFile).should("have.value", "");
  cy.get(send).should("be.enabled");
  cy.get(composer).type("{enter}");
  expectTurn(prompt);
}
