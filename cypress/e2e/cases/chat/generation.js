import { mockChat, mockChatStream } from "../../../support/chat.js";
import { mockConfig } from "../../../support/config.js";
import {
  inside,
  mockNarrativePreview,
  source,
} from "../../../support/editor.js";
import { mockFiles, visitSession } from "../../../support/files.js";
import {
  cataloguePreset,
  storyPreset,
} from "../../../fixtures/chat/composer.js";
import {
  opening,
  story,
  products,
  projects,
  catalogue,
  tool,
  question,
  code,
  formatted,
  untrusted,
  invalidStreams,
  failures,
} from "../../../fixtures/chat/generation.js";
import { extraFile, localCoast } from "../../../fixtures/chat/editor.js";
import { added, modified, contents } from "../../../fixtures/git/changes.js";
import { schemas } from "../../../fixtures/git/editor.js";
import title from "../../../fixtures/chat/title.json";
import clarification from "../../../fixtures/chat/clarification.json";

const composer = 'textarea[aria-label="Describe a change"]';
const conversation = '[aria-label="Session conversation"]';
const markdown = conversation + " .chat-markdown";
const header = 'header[aria-label="Session navigation"]';
const tabs = '[aria-label="Open files"] [role="tab"]';
const step = '[aria-label="Response progress"] [aria-current="step"]';
const progress = '[aria-label="Session chat"] [role="status"]';
const alert = '[aria-label="Session chat"] [role="alert"]';
const prompt = "Describe the coastal observations";
const incomplete = "The response did not include a complete draft or reply.";

/**
 * Detect either stage of publication, including creation of an empty PR.
 * @returns {void} Captures unexpected broker writes without making a live request.
 */
function watchWrites() {
  cy.intercept("POST", /\/api\/git\/(pulls|publish)$/, {
    statusCode: 503,
    fixture: "git/unavailable.json",
  }).as("write");
}

/**
 * Submit a prompt from the starter or the active PR.
 * @param {string} [text] - User text to send.
 * @returns {void} Uses the visible composer.
 */
function send(text = prompt) {
  cy.get(composer).type(text);
  cy.get('button[aria-label="Send (Enter)"]').click();
}

/**
 * Wait for the composer to leave its busy state before asserting no publication.
 * @returns {void} Rules out a pending generation and any broker writes.
 */
function expectIdle() {
  cy.get('form[aria-label="Session message"] button[type="submit"]').should(
    "have.attr",
    "title",
    "Type a message to send",
  );
  cy.get(step).should("not.exist");
  cy.get("@write.all").should("have.length", 0);
}

/**
 * Use an existing empty PR to isolate generation from the parallel naming request.
 * @returns {void} Opens chat and submits one turn.
 */
function askInSession() {
  watchWrites();
  mockFiles({ entries: [] });
  visitSession();
  send();
}

/**
 * Keep the preview local until a user explicitly chooses to publish.
 * @param {object} preset - Chat preset for this temporary workspace.
 * @returns {void} Verifies the in-progress route and first step.
 */
function startDraft(preset) {
  watchWrites();
  cy.viewport(1600, 900);
  mockConfig({ preset, publishing: { automatic: false } }, schemas);
  cy.visit("/");
  send();
  cy.location("search").should("match", /^\?draft=[\da-f-]+$/);
  cy.get(step).should("contain.text", "Generate content");
}

/**
 * Hold naming until Markdown is already visible, then release it before the final reply.
 * @returns {void} Checks pending metadata, slug resolution and incremental preview updates.
 */
export function streamNarrative() {
  const naming = Promise.withResolvers();
  const stream = mockChatStream();
  mockNarrativePreview();
  cy.intercept("POST", "/api/generate", async (req) => {
    expect(req.body).to.include({ stream: false, output_format: "text" });
    await naming.promise;
    req.reply({ body: title });
  }).as("title");
  startDraft(storyPreset);
  stream
    .request()
    .should("include", { profile: "storytelling", output_format: "markdown" });
  cy.get(header)
    .should("contain.text", "Waiting for session title")
    .and("contain.text", "Session number pending")
    .and("contain.text", "Session status and checks pending")
    .and("contain.text", "Branch pending");
  cy.get('button[aria-label="Submit for review"]').should("be.disabled");
  cy.wait("@preview");
  stream.text(opening);
  inside("textarea").should("have.value", opening).and("have.attr", "readonly");
  cy.then(() => naming.resolve());
  cy.wait("@title");
  cy.get(`${header} h1`).should("contain.text", title.message);
  cy.get(tabs)
    .should("have.length", 1)
    .and("have.attr", "title")
    .and("match", /^stories\/coastal-water-quality-report-[a-f0-9]{8}\.md$/);
  cy.get(step).should("contain.text", "Generate content");
  stream.text(story.markdown.slice(opening.length));
  inside("textarea").should("have.value", story.markdown);
  stream.finish(story);
  cy.contains("button", "Create draft").should("be.enabled");
  inside("textarea").should("have.value", story.markdown);
  cy.get("@preview.all").should("have.length", 1);
  expectIdle();
}

/**
 * Split a fenced OSC response inside each value and inspect both temporary tabs.
 * @returns {void} Checks the active raw source before and after the file boundaries.
 */
export function streamCatalogue() {
  const stream = mockChatStream();
  cy.intercept("POST", "/api/generate", { body: title }).as("title");
  startDraft(cataloguePreset);
  stream.request().should("include", {
    project_id: "earthcode-osc",
    output_format: "text_and_a2ui",
  });
  cy.wait("@title");
  const json = JSON.stringify(catalogue);
  const first = json.indexOf('"Coastal data"') + 5;
  const second = json.indexOf('"links"') + 4;
  stream.text("```json\n" + json.slice(0, first));
  cy.get(tabs).should("have.length", 1).and("have.attr", "title", products);
  source({ path: products }).should(
    "have.value",
    '{"id":"coast","title":"Coas',
  );
  stream.text(json.slice(first, second));
  cy.get(tabs).should(($tabs) => {
    expect([...$tabs].map((tab) => tab.title)).to.deep.equal([
      products,
      projects,
    ]);
  });
  source({ path: projects }).should("have.value", '{"id":"tides","lin');
  stream.text(json.slice(second) + "\n```");
  const text = JSON.stringify(catalogue.draft.files[projects], null, 2);
  source({ path: projects }).should("have.value", text);
  stream.finish({ text: "```json\n" + json + "\n```" });
  cy.contains(markdown, catalogue.message).should("be.visible");
  cy.get(tabs).should("have.length", 2);
  source({ path: projects }).should("have.value", text);
  cy.contains("button", "Create draft").should("be.enabled");
  expectIdle();
}

/**
 * Fail only the optional naming request while the draft is still streaming.
 * @returns {void} Confirms the completed draft supplies a usable title.
 */
export function fallbackTitle() {
  const stream = mockChatStream();
  cy.intercept("POST", "/api/generate", failures.server).as("failedTitle");
  startDraft(cataloguePreset);
  stream.request();
  cy.wait("@failedTitle");
  stream.finish(catalogue);
  cy.get(`${header} h1`).should("contain.text", catalogue.draft.title);
  cy.get(alert).should("not.exist");
  cy.contains("button", "Create draft").should("be.enabled");
  expectIdle();
}

/**
 * Keep the activity indicator until the final overlapping tool exits.
 * @returns {void} Verifies UTF-8 fragments and JSON framing never leak into the message.
 */
export function streamToolActivity() {
  const stream = mockChatStream();
  askInSession();
  stream.request();
  cy.get(step).should("contain.text", "Generate content");
  const other = { ...tool, toolCallId: "coast-2" };
  stream.emit("TOOL_CALL_START", tool);
  stream.emit("TOOL_CALL_START", other);
  cy.contains(progress, "Using tools").should("be.visible");
  stream.emit("TOOL_CALL_END", tool);
  const reply =
    "```json\n" + JSON.stringify({ message: question, draft: null }) + "\n```";
  const cut = reply.indexOf("Ålesund");
  stream.text(reply.slice(0, cut));
  cy.contains(markdown, "Which coast near").should("be.visible");
  cy.contains(progress, "Using tools").should("be.visible");
  stream.emit("TOOL_CALL_END", other);
  stream.text(reply.slice(cut));
  cy.contains(progress, "Generating response").should("be.visible");
  cy.contains(markdown, question).should("be.visible");
  stream.finish({ text: reply });
  cy.get(markdown)
    .should("contain.text", question)
    .and("not.contain.text", '"draft"');
  expectIdle();
}

/**
 * Turn streaming off through deployment config for an existing session.
 * @returns {void} Checks JSON request and response handling.
 */
export function receiveJson() {
  mockConfig({ backend: { baseUrl: "", stream: false } });
  cy.intercept("POST", "/api/generate", { body: clarification }).as("json");
  askInSession();
  cy.wait("@json").then(({ request }) => {
    expect(request.body.stream).to.equal(false);
    expect(request.headers.accept).to.equal("application/json");
  });
  cy.contains(markdown, clarification.message).should("be.visible");
  expectIdle();
}

/**
 * Render a rich clarification without opening a draft PR.
 * @returns {void} Exercises the renderer's copy and collapse actions with a local clipboard stub.
 */
export function renderClarification() {
  watchWrites();
  mockChat(formatted);
  cy.visit("/");
  cy.window().then((win) => {
    const copied = cy.stub().as("copy");
    cy.stub(win.navigator.clipboard, "write").callsFake(async ([item]) => {
      const text = await item.getType("text/plain");
      copied(await text.text());
    });
    // Embedded browsers may use the selected textarea instead of ClipboardItem.
    cy.stub(win.document, "execCommand").callsFake((command) => {
      if (command !== "copy") return false;
      copied(win.document.activeElement.value);
      return true;
    });
  });
  send();
  cy.contains(`${markdown} li`, "North pier").should("be.visible");
  cy.contains(`${markdown} th`, "Tide").should("exist");
  cy.contains(`${markdown} td`, "2 m").should("exist");
  cy.contains(`${markdown} a`, "Reference").should(
    "have.attr",
    "href",
    "https://example.org/tides",
  );
  cy.contains(`${markdown} pre`, code).scrollIntoView();
  cy.contains(`${markdown} pre`, code).should("be.visible");
  const block = `${markdown} [data-stream-markdown="code-block"]`;
  cy.get(`${block} button[aria-label*="Copy"]`).click();
  cy.get("@copy").should("have.been.calledOnce");
  cy.get("@copy").its("firstCall.args.0").should("contain", code);
  // The renderer keeps the same Collapse button for both states.
  const toggle = `${block} button[aria-label*="Collapse"]`;
  cy.get(toggle).click();
  cy.contains(`${markdown} pre`, code).should("not.be.visible");
  cy.get(toggle).click();
  cy.contains(`${markdown} pre`, code).scrollIntoView();
  cy.contains(`${markdown} pre`, code).should("be.visible");
  cy.location("search").should("include", "draft=");
  expectIdle();
}

/**
 * Keep assistant HTML inert and block external images while preserving allowed links.
 * @returns {void} Checks both the rendered document and image request count.
 */
export function sanitizeReply() {
  cy.intercept("GET", "https://images.example.invalid/**", {
    statusCode: 404,
  }).as("remote");
  mockChat(untrusted);
  askInSession();
  cy.contains(`${markdown} a`, "Safe reference").should(
    "have.attr",
    "href",
    "https://example.org/coast",
  );
  cy.get(markdown).find("iframe, #remote-action, img").should("not.exist");
  cy.get(`${markdown} a[href]`).should(($links) => {
    expect([...$links].map((link) => link.protocol)).to.deep.equal(["https:"]);
  });
  cy.get("@remote.all").should("have.length", 0);
  expectIdle();
}

/**
 * Stop a partial turn and let its transport continue delivering late events.
 * @returns {void} Checks cancellation reaches the request and no late content or files survive.
 */
export function stopGeneration() {
  const stream = mockChatStream();
  askInSession();
  stream.request();
  stream.text("Checking the shoreline");
  cy.contains(markdown, "Checking the shoreline").should("be.visible");
  cy.contains("button", "Stop").click();
  stream.aborted();
  stream.text("Late result");
  stream.finish(catalogue);
  cy.contains(markdown, "Stopped. No new files were saved.").should(
    "be.visible",
  );
  expectIdle();
  cy.get(conversation)
    .should("not.contain.text", "Late result")
    .and("not.contain.text", catalogue.message);
  cy.get(tabs).should("not.exist");
}

/**
 * Hold the second file's editor read after it was already included in chat context.
 * @returns {void} Verifies Stop prevents applying prepared changes to either file.
 */
export function stopPreparation() {
  const release = Promise.withResolvers();
  let reads = 0;
  watchWrites();
  mockFiles({ entries: [added, modified] });
  mockChat(extraFile);
  cy.intercept(
    {
      method: "GET",
      pathname: "/api/git/file",
      query: { path: modified.filename },
    },
    (req) => {
      if (++reads === 2) req.on("before:response", () => release.promise);
    },
  );
  visitSession();
  const coast = { path: added.filename };
  source(coast).type("{moveToEnd}!");
  send();
  cy.contains(progress, "Preparing editor changes").should("be.visible");
  cy.contains("button", "Stop").click();
  cy.then(() => release.resolve());
  cy.contains(markdown, "Stopped. No new files were saved.").should(
    "be.visible",
  );
  expectIdle();
  source(coast).should("have.value", localCoast);
  cy.get(`[role="tab"][title="${modified.filename}"]`).click();
  source({ path: modified.filename }).should(
    "have.value",
    contents[modified.filename],
  );
  cy.get('[aria-label="Open files"] [aria-label="Unsaved changes"]').should(
    "have.length",
    1,
  );
}

/**
 * Present an unusable response containing an otherwise publishable draft.
 * @param {string} body - SSE frames to return.
 * @param {string} message - Expected error feedback.
 * @returns {void} Checks automatic publication never starts.
 */
function rejectStream(body, message) {
  cy.intercept("POST", "/api/generate", {
    headers: { "content-type": "text/event-stream" },
    body,
  });
  askInSession();
  cy.contains(alert, message).should("be.visible");
  cy.get(tabs).should("not.exist");
  cy.contains("button", "Retry saving draft").should("not.exist");
  expectIdle();
}

/** @returns {void} Rejects a state delta without a final success marker. */
export function rejectIncomplete() {
  rejectStream(invalidStreams.incomplete, incomplete);
}

/** @returns {void} Rejects a stream ending halfway through an event. */
export function rejectTruncated() {
  rejectStream(
    invalidStreams.truncated,
    "The chat stream ended before its final event.",
  );
}

/** @returns {void} Prevents a refused draft from reaching the broker. */
export function rejectRefusal() {
  rejectStream(invalidStreams.refused, incomplete);
}

/** @returns {void} Checks an explicit stream error overrides a previous state delta. */
export function rejectRunError() {
  rejectStream(invalidStreams.failed, "Chat generation failed.");
}

/** @returns {void} Rejects a non-successful final event. */
export function rejectInterrupted() {
  rejectStream(invalidStreams.interrupted, "Generation could not complete.");
}

/**
 * Fail one HTTP request, then answer a new prompt on the same conversation.
 * @param {object} failure - Fixture for the first response.
 * @param {string} [detail] - Expected server guidance, if applicable.
 * @returns {void} Checks the error clears and exactly one subsequent request succeeds.
 */
function recover(failure, detail = "") {
  mockChat(clarification);
  cy.intercept(
    { method: "POST", pathname: "/api/generate", times: 1 },
    failure,
  ).as("failed");
  askInSession();
  cy.wait("@failed");
  cy.get(alert)
    .should("be.visible")
    .and(
      "have.text",
      `Chat request failed (HTTP ${failure.statusCode}). ${detail}`.trim(),
    );
  expectIdle();
  const followUp = "Use the northern coast";
  send(followUp);
  cy.wait("@generate").its("request.body.prompt").should("include", followUp);
  cy.contains(markdown, clarification.message).should("be.visible");
  cy.get(alert).should("not.exist");
  cy.get("@generate.all").should("have.length", 1);
  expectIdle();
}

/** @returns {void} Shows a bad request detail and accepts a subsequent prompt. */
export function recoverInvalid() {
  recover(failures.invalid, failures.invalid.body.detail);
}

/** @returns {void} Shows both validation details in server order. */
export function recoverValidation() {
  recover(failures.validation, "A title is required. Select a project.");
}

/** @returns {void} Preserves the backend's rate-limit guidance. */
export function recoverRateLimit() {
  recover(failures.rate, failures.rate.body.detail);
}

/** @returns {void} Reports a server failure without exposing a raw response. */
export function recoverServerError() {
  recover(failures.server);
}
