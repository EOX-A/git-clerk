import config from "../fixtures/config-v2.json";

/**
 * Serve the local configuration module with optional chat and schema settings.
 * @param {object} [chat] - Preset or feature flags to override for this visit.
 * @param {object[]} [schemaMap] - Inline file schema mappings for this visit.
 * @param {object} [settingsOverride] - Top-level runtime configuration for this visit.
 * @returns {void} Registers the runtime configuration before app startup.
 */
export function mockConfig(
  chat = {},
  schemaMap = config.schemaMap,
  settingsOverride = {},
) {
  const settings = {
    ...config,
    ...settingsOverride,
    schemaMap,
    chat: { ...config.chat, ...chat },
  };
  cy.intercept("GET", "/config-v2.js", {
    body: `globalThis.gitClerkConfig = ${JSON.stringify(settings)};`,
    headers: { "content-type": "application/javascript" },
  });
}
