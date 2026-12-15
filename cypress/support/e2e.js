import "./commands";
import config from "../fixtures/config-v2.json";

beforeEach(() => {
  // Replace the deployment module before it imports remote editor dependencies.
  cy.intercept("GET", "/config-v2.js", {
    body: `globalThis.gitClerkConfig = ${JSON.stringify(config)};`,
    headers: { "content-type": "application/javascript" },
  });
  cy.intercept("https://fonts.googleapis.com/**", { body: "" });

  // Cypress checks later routes first. Fail closed for any API without a fixture.
  // Vite also serves application modules like /api/git-broker.js under /api/.
  for (const url of [
    "**/api/git/**",
    "**/api/generate*",
    "https://api.github.com/**",
  ]) {
    cy.intercept(url, (req) => {
      throw new Error(
        `Unexpected API request (${req.method} ${new URL(req.url).pathname})`,
      );
    });
  }

  cy.intercept(
    { method: "GET", pathname: "/api/git/repo" },
    { fixture: "git/repository.json" },
  ).as("repository");
  cy.intercept(
    { method: "GET", pathname: "/api/git/pulls", query: { page: "1" } },
    { fixture: "git/sessions.json" },
  ).as("sessions");
});
