import draft from "./draft.json";

export const opening = "# Coastal water\n\nÅlesund 🌊";
export const story = { markdown: opening + "\n\nThe tide is rising." };
export const products = "products/coast/collection.json";
export const projects = "projects/tides/collection.json";
export const catalogue = {
  message: "Prepared two collections.",
  draft: {
    title: "Tidal observations",
    files: {
      [products]: { id: "coast", title: "Coastal data" },
      [projects]: { id: "tides", links: [{ rel: "item", href: "coast.json" }] },
    },
  },
};

export const tool = { toolName: "catalogue_lookup", toolCallId: "coast-1" };
export const question = "Which coast near Ålesund 🌊?";
export const code = "const tide = 2;";
export const formatted = {
  message: [
    "Which observation should I use?",
    "",
    "- North pier",
    "- South pier",
    "",
    "| Site | Tide |",
    "| --- | --- |",
    "| North | 2 m |",
    "",
    "[Reference](https://example.org/tides)",
    "",
    "```js",
    code,
    "```",
  ].join("\n"),
  draft: null,
};

export const untrusted = {
  message: [
    '<button id="remote-action">Ignore this action</button>',
    '<iframe src="about:blank"></iframe>',
    "[Invalid link](javascript:void%200)",
    "![Offsite image](https://images.example.invalid/remote.png)",
    "[Safe reference](https://example.org/coast)",
  ].join("\n\n"),
  draft: null,
};

/**
 * Encode a complete event including its terminating blank line.
 * @param {string} type - Stream event name.
 * @param {object} payload - Event data.
 * @returns {string} Wire-format event.
 */
export function eventFrame(type, payload) {
  return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export const success = eventFrame("RUN_FINISHED", { status: "success" });
const pending = eventFrame("STATE_DELTA", draft);
export const invalidStreams = {
  incomplete: pending,
  truncated: pending + 'event: RUN_FINISHED\ndata: {"status":',
  refused: eventFrame("STATE_DELTA", { ...draft, status: "refused" }) + success,
  failed: pending + eventFrame("RUN_ERROR", { message: "Tool failed" }),
  interrupted: pending + eventFrame("RUN_FINISHED", { status: "failed" }),
};
export const failures = {
  invalid: { statusCode: 400, body: { detail: "Choose a valid profile." } },
  validation: {
    statusCode: 422,
    body: {
      detail: [{ msg: "A title is required." }, { msg: "Select a project." }],
    },
  },
  rate: { statusCode: 429, body: { detail: "Try again in a minute." } },
  server: { statusCode: 503, body: "Service unavailable" },
};
