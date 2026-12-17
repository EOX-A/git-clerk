import { mockConfig } from "./config.js";
import { mockFiles, visitSession } from "./files.js";
import { mockChat } from "./chat.js";
import clarification from "../fixtures/chat/clarification.json";
import { uploadReceipt } from "../fixtures/git/uploads.js";

/** Convert a local base64 fixture into a Cypress file selection. */
export function selection(file) {
  return {
    contents: Cypress.Buffer.from(file.content, "base64"),
    fileName: file.name,
    mimeType: file.type,
  };
}

/** Attach a list through the composer's hidden native file input. */
export function attach(...files) {
  cy.get("form input[type=file]").selectFile(files.map(selection), {
    force: true,
  });
}

/** Open the composer with optional upload settings on an existing empty branch. */
export function mediaSession(mediaUpload = {}) {
  mockConfig({ features: { attachments: true } }, undefined, { mediaUpload });
  mockFiles({ entries: [] });
  mockChat(clarification);
  visitSession();
}

/** Respond to exactly the paths chosen by the app for this asset commit. */
export function mockUpload() {
  cy.intercept("POST", "/api/git/upload", (req) =>
    req.reply({ body: uploadReceipt(req.body.files) }),
  ).as("upload");
}
