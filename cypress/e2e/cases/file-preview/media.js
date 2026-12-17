import {
  expectSaved,
  inside,
  nameField,
  openEditor,
  source,
} from "../../../support/editor.js";
import {
  catalogue,
  editorBlob,
  narrative,
} from "../../../fixtures/git/editor.js";
import { schemaMap } from "../../../fixtures/git/tabs.js";
import media from "../../../fixtures/git/media.json";

const frame = "#previewFrame";
const toggle = 'button[aria-controls="file-edit-pane"]';
const viewer = "#viewer";
const pages = ".pdf-container";
const pageNumber = "#pdf-page";
const zoom = "#zoom-level";
const name = "Coast";

/**
 * Supply a local JSON preview alongside the existing catalogue schema.
 * @param {object} edit - Expected broker save.
 * @returns {void} Waits for the actual object sent to the iframe.
 */
function openCatalogue(edit) {
  const preview = "/catalogue-preview.html";
  cy.intercept("GET", preview, {
    fixture: "catalogue-preview.html",
    headers: { "content-type": "text/html" },
  }).as("cataloguePreview");
  openEditor([catalogue], {
    schemaMap: [{ ...schemaMap[0], preview }],
    edit,
  });
  cy.wait("@cataloguePreview");
  inside("input").should("have.value", JSON.parse(catalogue.text).name);
  cy.get(toggle).click();
}

/**
 * Round-trip Markdown via the preview and form without committing a Story wrapper.
 * @returns {void} Checks normalized UI text and the original CRLF convention on save.
 */
export function syncNarrative() {
  const markdown = "# Ocean\n\n**Tides**";
  const final = markdown + " today";
  openEditor([narrative], {
    edit: { path: narrative.path, text: final.replaceAll("\n", "\r\n") },
  });
  cy.wait("@preview");
  inside("textarea")
    .should("have.value", narrative.text.replaceAll("\r\n", "\n"))
    .type("{selectall}# Ocean{enter}{enter}**Tides**");
  inside("#apply").click();
  cy.get(toggle).click();
  cy.get("#file-mode-content eox-jsonform")
    .shadow()
    .find("textarea:visible")
    .should("have.value", markdown)
    .type("{moveToEnd} today");
  inside("textarea").should("have.value", final);
  cy.get("#file-mode-source").click();
  source(narrative).should("have.value", final);
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Apply a structured preview edit to the mounted form and send a form edit back.
 * @returns {void} Verifies the resulting JSON source and exact committed content.
 */
export function syncCatalogue() {
  const edited = name + " survey";
  const text = JSON.stringify({ name: edited }, null, 2);
  openCatalogue({ path: catalogue.path, text });
  nameField().should("have.value", JSON.parse(catalogue.text).name);
  inside("input").type("{selectall}" + name);
  inside("button").click();
  nameField().should("have.value", name);
  nameField().type("{end} survey");
  nameField().blur();
  inside("input").should("have.value", edited);
  cy.get("#file-mode-source").click();
  source(catalogue).should("have.value", text);
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Interrupt the JSON preview with invalid source, then finish the object.
 * @returns {void} Checks the new frame receives the repaired value instead of the old one.
 */
export function repairPreview() {
  const text = JSON.stringify({ name });
  openCatalogue({ path: catalogue.path, text });
  cy.get("#file-mode-source").click();
  source(catalogue).clear();
  cy.contains('[role="alert"]', "Fix the invalid JSON in Source").should(
    "be.visible",
  );
  cy.get(frame).should("not.exist");
  source(catalogue).type(text, {
    parseSpecialCharSequences: false,
  });
  cy.wait("@cataloguePreview");
  inside("input").should("have.value", name);
  cy.get("#file-mode-editor").click();
  nameField().should("have.value", name);
  cy.get("@save.all").should("have.length", 0);
  cy.contains("button", "Save changes").click();
  expectSaved();
}

/**
 * Check the active preview document before querying any media controls.
 * @param {object} file - Current repository file.
 * @returns {void} Waits for the built-in viewer to replace the initial blank iframe.
 */
function expectViewer(file) {
  cy.get(frame)
    .should("be.visible")
    .and("have.attr", "title", `Preview of ${file.path}`);
  cy.get(frame)
    .its("0.contentDocument")
    .should((doc) => {
      expect(doc.location.pathname).to.equal("/default-preview.html");
      expect(doc.readyState).to.equal("complete");
    });
  cy.get(toggle).should("not.exist");
  cy.get("#file-edit-pane").should("not.exist");
}

/**
 * Open media without a schema or a custom preview and uncover the PDF controls.
 * @param {object} file - First file to display.
 * @param {...object} others - Additional tabs.
 * @returns {void} Uses the application's default media viewer.
 */
function openMedia(file, ...others) {
  openEditor([file, ...others], { schemaMap: [] });
  cy.get('button[aria-label="Minimize chat"]').click();
  expectViewer(file);
}

/**
 * Check browser-decoded metadata for the short silent WAV or two-frame WebM.
 * @param {string} tag - Native media element.
 * @param {number} duration - Expected length in seconds.
 * @returns {void} Checks the actual media resource loaded with controls.
 */
function expectPlayer(tag, duration) {
  inside(`${viewer} ${tag}`)
    .should("be.visible")
    .and(($player) => {
      const player = $player[0];
      expect(player.src).to.match(/^blob:/);
      expect(player.controls).to.equal(true);
      expect(player.error).to.equal(null);
      expect(player.readyState).to.be.at.least(1);
      expect(player.duration).to.be.closeTo(duration, 0.001);
    });
}

/**
 * Decode the PNG fixture in the built-in viewer.
 * @returns {void} Checks the image dimensions, accessible filename and object URL.
 */
export function previewImage() {
  openMedia(media.image);
  inside("#viewer img")
    .should("be.visible")
    .and(($image) => {
      const image = $image[0];
      expect(image.alt).to.equal("ocean.png");
      expect(image.src).to.match(/^blob:/);
      expect(image.naturalWidth).to.equal(32);
      expect(image.naturalHeight).to.equal(24);
    });
}

/**
 * Load a WAV from the broker without starting playback.
 * @returns {void} Checks native audio metadata.
 */
export function previewAudio() {
  openMedia(media.audio);
  expectPlayer("audio", 0.025);
}

/**
 * Load a WebM from the broker without starting playback.
 * @returns {void} Confirms inline video and the encoded dimensions.
 */
export function previewVideo() {
  openMedia(media.video);
  expectPlayer("video", 1);
  inside("video").should(($video) => {
    expect($video[0].playsInline).to.equal(true);
    expect($video[0].videoWidth).to.equal(32);
    expect($video[0].videoHeight).to.equal(24);
  });
}

/**
 * Check the centre pixel of a rendered page in the red, green and blue PDF.
 * @param {number} number - One-based PDF page number.
 * @returns {void} Waits for PDF.js to paint the corresponding canvas.
 */
function expectPage(number) {
  inside(pageNumber).should("have.text", `Page ${number} of 3`);
  inside(`[data-page-number="${number}"] canvas`).should(($canvas) => {
    const canvas = $canvas[0];
    const pixel = canvas
      .getContext("2d")
      .getImageData(canvas.width / 2, canvas.height / 2, 1, 1);
    const expected = [0, 0, 0, 255];
    expected[number - 1] = 255;
    expect([...pixel.data]).to.deep.equal(expected);
  });
}

/**
 * Scroll the PDF.js container through all three pages and back.
 * @returns {void} Checks rendered pixels and the current page counter both ways.
 */
export function scrollPdf() {
  openMedia(media.pdf);
  inside(pages).should("have.attr", "aria-label", "colours.pdf");
  expectPage(1);
  inside(pages).scrollTo("center");
  expectPage(2);
  inside(pages).scrollTo("bottom");
  expectPage(3);
  inside(pages).scrollTo("top");
  expectPage(1);
}

/**
 * Drive a native zoom button up to its disabled state with a finite click budget.
 * @param {string} selector - Zoom control in the preview.
 * @param {string} limit - Expected percentage at the stop.
 * @returns {void} Checks both the displayed zoom limit and disabled button.
 */
function reachZoomLimit(selector, limit) {
  inside(selector)
    .should("be.enabled")
    .then(([button]) => {
      for (let step = 0; step < 60 && !button.disabled; step++) button.click();
    });
  inside(zoom).should("have.text", limit);
  inside(selector).should("be.disabled");
}

/**
 * Check that zoom affects the page itself as well as the toolbar.
 * @returns {void} Verifies both limits and the ability to zoom back from the minimum.
 */
export function zoomPdf() {
  openMedia(media.pdf);
  expectPage(1);
  const first = '[data-page-number="1"]';
  inside(first).then(([page]) => {
    const initial = page.clientWidth;
    inside("#zoom-in").click();
    inside(first).should(($page) =>
      expect($page[0].clientWidth).to.be.greaterThan(initial),
    );
  });
  reachZoomLimit("#zoom-out", "10%");
  reachZoomLimit("#zoom-in", "2500%");
  inside("#zoom-out").should("be.enabled");
}

/**
 * Open a malformed PDF with the actual worker.
 * @returns {void} Verifies the failure replaces the loading state and viewer.
 */
export function rejectCorruptPdf() {
  openMedia(media.corrupt);
  inside('#viewer [role="status"]').should(
    "have.text",
    "This PDF could not be displayed.",
  );
  inside(viewer).find(".pdf-layout, canvas").should("not.exist");
}

/**
 * Report one page error through PDF.js while keeping the other pages usable.
 * @returns {void} Checks the error is scoped to the affected page.
 */
export function reportPageError() {
  // Read the module as text because Cypress parses .js fixtures as objects.
  cy.readFile("cypress/fixtures/pdf-page-error.js", "utf8").then((body) => {
    cy.intercept("GET", /\/pdfjs\/pdf_viewer\.js$/, {
      body,
      headers: { "content-type": "application/javascript" },
    }).as("pageError");
  });
  openMedia(media.pdf);
  cy.wait("@pageError");
  inside('[data-page-number="1"] [role="status"]').should(
    "have.text",
    "This page could not be displayed.",
  );
  inside(pages).scrollTo("center");
  expectPage(2);
  inside('[data-page-number="2"] [role="status"]').should("not.exist");
}

/**
 * Hold the PDF response until a later audio selection has finished loading.
 * @returns {void} Confirms neither the old image nor the delayed PDF replaces the audio.
 */
export function switchMedia() {
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  cy.intercept(
    {
      method: "GET",
      middleware: true,
      pathname: "/api/git/file",
      query: { path: media.pdf.path },
    },
    async (req) => {
      started.resolve();
      await release.promise;
      req.reply({ body: editorBlob(media.pdf) });
    },
  ).as("latePdf");
  openMedia(media.image, media.pdf, media.audio);
  inside("img").should("be.visible");
  cy.get(`[role="tab"][title="${media.pdf.path}"]`).click();
  cy.then(() => started.promise);
  cy.get(frame).should("not.exist");
  cy.get(`[role="tab"][title="${media.audio.path}"]`).click();
  expectViewer(media.audio);
  expectPlayer("audio", 0.025);
  cy.then(() => release.resolve());
  cy.wait("@latePdf");
  expectViewer(media.audio);
  expectPlayer("audio", 0.025);
  inside(viewer).find("img, .pdf-layout").should("not.exist");
}
