import title from "../fixtures/chat/title.json";

/**
 * Reply to the parallel title and streaming content requests for a first turn.
 * @param {object} reply - Final chat payload for the stream.
 * @param {object} [timing] - Optional promises controlling when each response arrives.
 * @param {Promise<void>} [timing.titleReady] - Release the generated title.
 * @param {Promise<void>} [timing.replyReady] - Release the final chat stream.
 * @returns {void} Registers the generation fixture and request alias.
 */
export function mockChat(reply, { titleReady, replyReady } = {}) {
  cy.intercept("POST", "/api/generate", async (req) => {
    if (req.body.stream === false && req.body.output_format === "text") {
      await titleReady;
      return req.reply({ body: title });
    }
    expect(req.body.stream).to.equal(true);
    await replyReady;
    req.reply({
      headers: { "content-type": "text/event-stream" },
      body: [
        "event: STATE_DELTA",
        `data: ${JSON.stringify(reply)}`,
        "",
        "event: RUN_FINISHED",
        'data: {"status":"success"}',
        "",
        "",
      ].join("\n"),
    });
  }).as("generate");
}
