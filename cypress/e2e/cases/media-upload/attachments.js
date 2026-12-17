import {
  attach,
  mediaSession,
  selection,
  mockUpload,
} from "../../../support/media.js";
import { send, composer } from "../../../support/publishing.js";
import { photo, pdf, assetRoot } from "../../../fixtures/git/uploads.js";

const chips = 'form button[title="Remove"]';
const alert = '[aria-label="Session chat"] [role=alert]';

/** Keeps picker, dropped and pasted files in order and removes only the selected chip. */
export function collectAttachments() {
  mediaSession();
  attach(photo);
  cy.get("form img").should("have.attr", "alt", photo.name).and("exist");
  cy.get("form img").should((img) =>
    expect(img[0].naturalWidth).to.be.greaterThan(0),
  );
  cy.get(composer)
    .closest("form")
    .selectFile(selection(pdf), { action: "drag-drop" });
  cy.get(composer).then(([field]) => {
    const win = field.ownerDocument.defaultView;
    const data = new win.DataTransfer();
    data.items.add(
      new win.File([selection(photo).contents], "pasted.png", {
        type: photo.type,
      }),
    );
    field.dispatchEvent(
      new win.ClipboardEvent("paste", {
        clipboardData: data,
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  cy.get(chips).should((buttons) =>
    expect([...buttons].map((b) => b.ariaLabel)).to.deep.equal(
      [photo.name, pdf.name, "pasted.png"].map((name) => "Remove " + name),
    ),
  );
  cy.get(`button[aria-label="Remove ${pdf.name}"]`).click();
  cy.get(chips).should("have.length", 2);
  cy.get("form img").should("have.length", 2);
  cy.get("form").should("not.contain.text", pdf.name);
}

/** Preserves the prompt and attachments after count and per-file size errors. */
export function enforceLimits() {
  mediaSession({ maxFiles: 1, maxFileSize: photo.size });
  attach(photo, pdf);
  const prompt = "Summarise these files";
  send(prompt);
  cy.get(alert).should("contain.text", "Attach at most 1");
  cy.get(chips).should("have.length", 2).first().click();
  cy.get(composer).should("have.value", prompt).type("{enter}");
  cy.get(alert)
    .should("contain.text", pdf.name)
    .and("contain.text", "size limit");
  cy.get(chips).should("have.length", 1);
  cy.get(composer).should("have.value", prompt);
  cy.get("@generate.all").should("have.length", 0);
}

/** Sends image and PDF bytes inline for summarisation without uploading assets. */
export function inlineContext() {
  mediaSession();
  attach(photo, pdf);
  send("Summarise the attached image and PDF");
  cy.wait("@generate")
    .its("request.body.attachments")
    .should(
      "deep.equal",
      [photo, pdf].map((file) => ({
        name: file.name,
        media_type: file.type,
        size: file.size,
        source: "context",
        data_url: `data:${file.type};base64,${file.content}`,
      })),
    );
  cy.get('[aria-label="Message attachments"] li').should("have.length", 2);
  cy.get('[aria-label="Message attachments"] a').should("not.exist");
}

/** Commits a PDF requested explicitly as an upload. */
export function explicitUpload() {
  mockUpload();
  mediaSession();
  attach(pdf);
  send("Upload the PDF to the repository");
  cy.wait("@upload")
    .its("request.body.files.0")
    .should("include", { content_base64: pdf.content, content_type: pdf.type });
  cy.wait("@generate")
    .its("request.body.attachments.0")
    .should("include", { name: pdf.name, source: "repo" })
    .and("not.have.property", "data_url");
  cy.contains('[aria-label="Message attachments"] a', pdf.name)
    .should("have.attr", "href")
    .and("include", assetRoot);
}

/** Embeds the image and keeps a context PDF first in the request. */
export function mixedContext() {
  mockUpload();
  mediaSession();
  attach(pdf, photo);
  send("Embed the image in the story and describe the PDF");
  cy.wait("@upload")
    .its("request.body.files")
    .should("have.length", 1)
    .its("0.content_base64")
    .should("eq", photo.content);
  cy.wait("@generate").then(({ request }) => {
    const [first, second] = request.body.attachments;
    expect(first).to.include({
      source: "context",
      name: pdf.name,
      data_url: `data:application/pdf;base64,${pdf.content}`,
    });
    expect(second)
      .to.include({
        source: "repo",
        name: photo.name,
        url: assetRoot + second.path,
      })
      .and.not.have.property("data_url");
  });
  cy.get('[aria-label="Message attachments"] li').should((items) =>
    expect([...items].map((item) => item.title)).to.deep.equal([
      pdf.name,
      photo.name,
    ]),
  );
}
