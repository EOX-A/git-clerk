import config from "../fixtures/config-v2.json";

/**
 * Serve the local configuration module with optional per-test chat settings.
 * @param {object} [chat] - Preset or feature flags to override for this visit.
 * @returns {void} Registers the runtime configuration before app startup.
 */
export function mockConfig(chat = {}) {
  const settings = { ...config, chat: { ...config.chat, ...chat } };
  cy.intercept("GET", "/config-v2.js", {
    body: `globalThis.gitClerkConfig = ${JSON.stringify(settings)};`,
    headers: { "content-type": "application/javascript" },
  });
}
