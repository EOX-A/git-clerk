import { mockSessionCreation } from "./sessions.js";
import reply from "../fixtures/chat/draft.json";
import published from "../fixtures/git/published.json";
import addedFile from "../fixtures/git/added-file.json";
import created from "../fixtures/git/session-created.json";
import { editorBlob } from "../fixtures/git/editor.js";
import { manualCommit } from "../fixtures/git/recovery.js";
import title from "../fixtures/chat/title.json";
import { eventFrame, success } from "../fixtures/chat/generation.js";

/**
 * Reply to title requests separately so they never consume a conversation turn.
 * @param {object|object[]} reply - A reusable payload or an ordered list of turn responses.
 * @param {object} [timing] - Optional promises controlling when each response arrives.
 * @param {Promise<void>} [timing.titleReady] - Release the generated title.
 * @param {Promise<void>} [timing.replyReady] - Release the final chat stream.
 * @returns {void} Registers the generation fixture and request alias.
 */
export function mockChat(reply, { titleReady, replyReady } = {}) {
  const turns = Array.isArray(reply) ? [...reply] : null;
  cy.intercept("POST", "/api/generate", async (req) => {
    if (req.body.stream === false && req.body.output_format === "text") {
      await titleReady;
      return req.reply({ body: title });
    }
    expect(req.body.stream).to.equal(true);
    const payload = turns ? turns.shift() : reply;
    expect(payload, "fixture for this generation turn").to.exist;
    await replyReady;
    req.reply({
      headers: { "content-type": "text/event-stream" },
      body: eventFrame("STATE_DELTA", payload) + success,
    });
  }).as("generate");
}

/**
 * Hold the file commit until the pending row has been checked. Return the
 * confirmed commit on subsequent detail and changed-file reads.
 * @param {Promise<void>} ready - Resolves when the test allows publication.
 * @param {object} [edit] - Expected manual edit immediately after publication.
 * @returns {void} Registers generation and broker responses for one new draft.
 */
export function mockPublication(ready, edit) {
  mockChat(reply);
  let session;
  mockSessionCreation((req, draft) => {
    session = draft;
    req.reply({ body: draft });
  });
  cy.intercept("POST", "/api/git/publish", async (req) => {
    expect(req.body.target_branch).to.equal(session.head_branch);
    if (edit && session.head_sha === published.commit_sha) {
      expect(req.body.files).to.deep.equal({ [edit.path]: edit.text });
      session.head_sha = manualCommit.commit_sha;
      req.alias = "manualSave";
      return req.reply({
        body: {
          ...manualCommit,
          pr_number: session.number,
          branch: session.head_branch,
        },
      });
    }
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
  if (edit) {
    const file = published.files_committed.find(
      ({ path }) => path === edit.path,
    );
    const blob = editorBlob(
      { path: edit.path, text: reply.draft.files[edit.path] },
      file.sha,
    );
    cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
      expect(req.query).to.include({
        path: edit.path,
        ref: session.head_branch,
      });
      req.reply({ body: blob });
    }).as("preflight");
  }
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
 * Deliver one generation in controlled pieces. Cypress buffers intercepted HTTP
 * responses, so use a browser stream for incremental reads. Other requests,
 * including parallel title generation, still use the normal intercepts.
 * @returns {object} Cypress commands to start, advance and finish this stream.
 */
export function mockChatStream() {
  const started = Promise.withResolvers();
  let controller;
  let signal;
  cy.on("window:before:load", (win) => {
    const fetch = win.fetch.bind(win);
    win.fetch = (url, options) => {
      if (url !== "/api/generate" || options?.method !== "POST")
        return fetch(url, options);
      const request = JSON.parse(options.body);
      if (!request.stream) return fetch(url, options);
      expect(controller, "one generation request").to.be.undefined;
      signal = options.signal;
      const body = new win.ReadableStream({
        start(stream) {
          controller = stream;
        },
      });
      started.resolve(request);
      return Promise.resolve(
        new win.Response(body, {
          headers: { "content-type": "text/event-stream" },
        }),
      );
    };
  });

  // Send individual UTF-8 bytes so neither a frame nor a code point needs
  // to fit inside one read. The test controls when the next event arrives.
  const emit = (type, data) => {
    cy.then(() => {
      const bytes = new TextEncoder().encode(eventFrame(type, data));
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
    });
  };

  return {
    request: () => cy.then(() => started.promise),
    text: (chunk) => emit("TEXT_MESSAGE_CONTENT", { chunk }),
    emit,
    finish(payload) {
      emit("STATE_DELTA", payload);
      emit("RUN_FINISHED", { status: "success" });
      cy.then(() => controller.close());
    },
    aborted: () => cy.then(() => expect(signal.aborted).to.equal(true)),
  };
}
