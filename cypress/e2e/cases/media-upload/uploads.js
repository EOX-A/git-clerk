import { mockConfig } from "../../../support/config.js";
import { mockChat } from "../../../support/chat.js";
import { mockBranch, send, saved } from "../../../support/publishing.js";
import {
  mockUpload,
  mediaSession,
  attach,
  selection,
} from "../../../support/media.js";
import { inside, openEditor } from "../../../support/editor.js";
import { photo, customUrl, assetRoot } from "../../../fixtures/git/uploads.js";
import { session } from "../../../fixtures/git/changes.js";
import { narrative } from "../../../fixtures/git/editor.js";
import { author, rejected } from "../../../fixtures/chat/publishing.js";
import draft from "../../../fixtures/chat/draft.json";
import created from "../../../fixtures/git/session-created.json";

const prompt = "Upload this image to the repository";
const links = '[aria-label="Message attachments"] a';
const alert = '[aria-label="Session chat"] [role=alert]';

/** Creates a single starter branch before uploading and publishing to it. */
export function starterUpload() {
  mockConfig({ features: { attachments: true } });
  mockBranch();
  mockUpload();
  mockChat(draft);
  cy.visit("/");
  attach(photo);
  send(prompt);
  cy.wait("@createSession").then(({ request }) => {
    const branch = request.body.head_branch;
    cy.wait("@upload")
      .its("request.body.target_branch")
      .should("equal", branch);
    cy.wait("@publish").its("request.body").should("deep.include", {
      target_branch: branch,
      files: draft.draft.files,
    });
    cy.get("@generate.all").should((requests) => {
      const turns = requests.filter(({ request }) => request.body.stream);
      expect(turns).to.have.length(1);
      expect(turns[0].request.headers["x-git-session-branch"]).to.equal(branch);
      expect(turns[0].request.body.attachments[0].source).to.equal("repo");
    });
  });
  cy.get(saved).should("contain.text", `#${created.number}`);
  cy.location("pathname").should("eq", `/${created.number}`);
  cy.get("@createSession.all").should("have.length", 1);
  cy.get("@upload.all").should("have.length", 1);
  cy.get("@publish.all").should("have.length", 1);
}

/** Commits duplicate filenames together under distinct sanitised paths and links. */
export function batchUpload() {
  mockUpload();
  mediaSession({ path: "/story assets/north/" });
  attach(photo, photo);
  send("Upload these images");
  cy.wait("@upload").then(({ request: { body } }) => {
    expect(body.target_branch).to.equal(session.head_branch);
    expect(body.author).to.deep.equal(author);
    expect(body.files).to.have.length(2);
    const paths = body.files.map((file) => file.path);
    expect(new Set(paths).size).to.equal(2);
    for (const file of body.files) {
      expect(file.path).to.match(
        /^story assets\/north\/north-coast-[a-f0-9]{8}\.png$/,
      );
      expect(file).to.include({
        content_type: photo.type,
        content_base64: photo.content,
      });
    }
    cy.get(links).should((items) =>
      expect([...items].map((item) => item.href)).to.deep.equal(
        paths.map((path) => encodeURI(assetRoot + path)),
      ),
    );
  });
  cy.wait("@generate").its("request.body.attachments").should("have.length", 2);
  cy.get("@upload.all").should("have.length", 1);
}

/** Returns a permanent URL and a decodable local fallback to the narrative frame. */
export function previewUpload() {
  mockUpload();
  openEditor([narrative]);
  inside("input[type=file]").selectFile(selection(photo), { force: true });
  cy.wait("@upload").then(({ request }) => {
    expect(request.body.target_branch).to.equal(session.head_branch);
    inside("#upload-result").should(
      "have.text",
      assetRoot + request.body.files[0].path,
    );
  });
  inside("img").should((img) => {
    expect(img[0].src).to.match(/^blob:/);
    expect(img[0].naturalWidth).to.be.greaterThan(0);
  });
}

/** Refuses file messages from a read-only preview. */
export function readOnlyUpload() {
  openEditor([narrative], { writable: false });
  inside("textarea").should("have.attr", "readonly");
  inside("input[type=file]").selectFile(selection(photo), { force: true });
  inside("#upload-result").should("contain.text", "read-only");
  inside("img").should("not.have.attr", "src");
}

/** Blocks uploads if the starter cannot obtain a branch. */
export function missingBranch() {
  mockConfig({ features: { attachments: true } });
  mockBranch({ create: () => rejected });
  mockChat(draft);
  cy.visit("/");
  attach(photo);
  send(prompt);
  cy.wait("@createSession");
  cy.get(alert).should("be.visible");
  cy.get(links).should("not.exist");
  cy.get(saved).should("not.exist");
  cy.get("@publish.all").should("have.length", 0);
}

/** Stops before generation if an asset write fails. */
export function failUpload() {
  cy.intercept("POST", "/api/git/upload", rejected).as("upload");
  mediaSession();
  attach(photo);
  send(prompt);
  cy.wait("@upload");
  cy.get(alert).should("be.visible");
  cy.get(links).should("not.exist");
  cy.get(saved).should("not.exist");
  cy.get("@generate.all").should("have.length", 0);
}

/** Uses the configured custom uploader and forwards the returned URL. */
export function customUpload() {
  mediaSession({ target: "custom" });
  cy.window().then((win) => {
    win.gitClerkConfig.mediaUpload.customUpload = cy
      .stub()
      .resolves([{ url: customUrl }])
      .as("custom");
  });
  attach(photo);
  send(prompt);
  cy.wait("@generate").its("request.body.attachments.0").should("include", {
    url: customUrl,
    name: photo.name,
    media_type: photo.type,
  });
  cy.get("@custom")
    .should("have.been.calledOnce")
    .then((stub) => {
      const [files, context] = stub.firstCall.args;
      expect(files[0].name).to.equal(photo.name);
      expect(context.session.branch).to.equal(session.head_branch);
      expect(context.user.username).to.equal(author.username);
    });
  cy.get(links).should("have.attr", "href", customUrl);
}

/** Explains a missing custom uploader. */
export function missingUploader() {
  mediaSession({ target: "custom" });
  attach(photo);
  send(prompt);
  cy.get(alert).should("contain.text", "customUpload function is required");
  cy.get(links).should("not.exist");
  cy.get("@generate.all").should("have.length", 0);
}

/** Reports the unconfigured bucket directly to the uploading preview. */
export function bucketUpload() {
  openEditor([narrative]);
  cy.window().then((win) => {
    win.gitClerkConfig.mediaUpload = { target: "bucket" };
  });
  inside("input[type=file]").selectFile(selection(photo), { force: true });
  inside("#upload-result").should(
    "contain.text",
    "Bucket media upload is not configured",
  );
  inside("img").should("not.have.attr", "src");
}
