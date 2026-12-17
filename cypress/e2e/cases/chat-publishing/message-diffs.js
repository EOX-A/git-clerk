import { mockChat } from "../../../support/chat.js";
import { mockConfig } from "../../../support/config.js";
import { mockBranch, send, card, saved } from "../../../support/publishing.js";
import { visitSession } from "../../../support/files.js";
import {
  collections,
  changed,
  changedPath,
  reply,
  nestedPath,
  manyLines,
  unavailable,
} from "../../../fixtures/chat/publishing.js";
import { cataloguePreset } from "../../../fixtures/chat/composer.js";
import { session } from "../../../fixtures/git/changes.js";
import { binary, oversized, editorBlob } from "../../../fixtures/git/editor.js";

const diff = '[aria-label="Changes from this message"]';

/** Expand just the selected message's diff. */
function show(index = 0) {
  cy.get(card).eq(index).contains("button", "View changes").click();
}

/** Expands and collapses a long file preview with its full path and truncation notice. */
export function previewCard() {
  mockConfig({ publishing: { automatic: false } });
  mockBranch({ existing: true });
  mockChat(reply({ [nestedPath]: "A".repeat(50000) + "hidden" }));
  visitSession();
  send();
  cy.get(card).should("contain.text", "Generated files");
  cy.get(`summary [title="${nestedPath}"]`).click();
  cy.get(`pre[aria-label="File preview of ${nestedPath}"]`)
    .invoke("text")
    .should("have.length", 50000);
  cy.get(card).should("contain.text", "Preview limited to 50,000 characters.");
  cy.get(`summary [title="${nestedPath}"]`).click();
  cy.get(`${card} pre`).should("not.exist");
}

/** Preserves the original six catalogue files and isolates the next one-file diff. */
export function compareTurns() {
  mockConfig({ preset: cataloguePreset });
  mockBranch();
  mockChat([reply(collections), reply(changed)]);
  cy.visit("/");
  send("Create six collections");
  cy.get(saved).should("have.length", 1);
  send("Revise the third description");
  cy.get(saved).should("have.length", 2);
  show();
  show(1);
  cy.get(diff).should("have.length", 2);
  cy.get(diff)
    .first()
    .within(() => {
      cy.get("h4").should("have.length", 6);
      for (const [path, file] of Object.entries(collections))
        cy.contains("h4", path)
          .parent()
          .should("contain.text", file.description)
          .and("not.contain.text", "Updated northern");
    });
  cy.get(diff)
    .last()
    .within(() => {
      cy.get("h4").should("have.length", 1).and("have.text", changedPath);
      cy.get(".bg-del-bg").should("contain.text", "Original station 2");
      cy.get(".bg-add-bg").should("contain.text", "Updated northern station");
    });
  cy.get(card).first().contains("button", "Hide changes").click();
  cy.get(diff)
    .should("have.length", 1)
    .and("contain.text", "Updated northern station");
  cy.get(card).last().contains("button", "Hide changes").click();
  cy.get(diff).should("not.exist");
}

/** Retries the previous revision and reveals the next 200 lines on demand. */
export function paginateDiff() {
  let first = true;
  mockBranch({
    existing: true,
    read: (_path, ref) => {
      if (first && ref === session.head_sha) {
        first = false;
        return unavailable;
      }
    },
  });
  mockChat(reply({ [nestedPath]: manyLines }));
  visitSession();
  send();
  cy.get(saved).should("exist");
  show();
  cy.get(diff).should("contain.text", "Could not load the previous version.");
  cy.contains(`${diff} button`, "Retry").click();
  const lines = `${diff} .whitespace-pre`;
  cy.get(lines).should("have.length", 200);
  cy.contains("button", "Show more lines").click();
  cy.get(lines).should("have.length", 400);
  cy.contains("button", "Show more lines").click();
  cy.get(lines).last().should("have.text", "+Reading 420");
  cy.contains("button", "Show more lines").should("not.exist");
}

/** Distinguishes missing paths, empty additions, identical text and unreadable revisions. */
export function diffFallbacks() {
  const unchanged = "stable.md";
  const files = {
    "empty.md": "",
    [unchanged]: "same",
    [binary.path]: "now text",
    [oversized.path]: "smaller",
  };
  mockBranch({
    existing: true,
    read: (path, ref) => {
      if (ref !== session.head_sha) return;
      const file = [
        binary,
        oversized,
        { path: unchanged, text: files[path] },
      ].find((item) => item.path === path);
      if (file) return { body: editorBlob(file) };
    },
  });
  mockChat(reply(files));
  visitSession();
  send();
  cy.get(saved).should("exist");
  show();
  cy.get(diff)
    .should("contain.text", "Added an empty file.")
    .and("contain.text", "No text changes in this turn.");
  for (const file of [binary, oversized])
    cy.contains(`${diff} h4`, file.path)
      .parent()
      .should("contain.text", "A text comparison is unavailable");
}

/** Reports when the broker did not supply a pre-save revision. */
export function missingRevision() {
  mockBranch({ existing: true, pr: { ...session, head_sha: null } });
  mockChat(reply({ [nestedPath]: "New content" }));
  visitSession();
  send();
  cy.get(saved).should("exist");
  show();
  cy.get(diff).should(
    "contain.text",
    "The saved revision is unavailable for this message.",
  );
  cy.get("@revision.all").should("have.length", 0);
}
