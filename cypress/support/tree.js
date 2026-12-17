import { visitSession } from "./files.js";

export const panel = "#drawer-files";

/**
 * Visit the session and switch the drawer from Changes to Files.
 * @returns {void} Opens the tree, including when its root read fails.
 */
export function openTree() {
  visitSession();
  cy.get('button[aria-controls="session-file-drawer"]').click();
  cy.get('[role="tab"][aria-controls="drawer-files"]').click();
  cy.get(panel).should("be.visible");
}

/**
 * Find a row by its repository path, including when names repeat.
 * @param {string} path - File or folder path.
 * @returns {Cypress.Chainable} Matching tree button.
 */
export function row(path) {
  return cy.get(`${panel} button[title="${path}"]`);
}
