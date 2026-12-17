import created from "../fixtures/git/session-created.json";
import emptyFile from "../fixtures/git/empty-file.json";
import addedFile from "../fixtures/git/added-file.json";

/**
 * Serve an empty repository tree when a workspace opens.
 * @returns {void} Registers the directory fixture.
 */
export function mockEmptyTree() {
  cy.intercept(
    { method: "GET", pathname: "/api/git/tree" },
    { fixture: "git/tree-empty.json" },
  );
}

/**
 * Record each draft in this test so subsequent reads reflect the submitted
 * title, generated branch and optional blank narrative.
 * @param {Function} [respond] - Override the POST response after recording the draft.
 * @returns {void} Registers creation, detail, changed file and workspace fixtures.
 */
export function mockSessionCreation(
  respond = (req, draft) => req.reply({ body: draft }),
) {
  const drafts = new Map();
  mockEmptyTree();
  cy.intercept("POST", "/api/git/pulls", (req) => {
    const { title, head_branch, initial_files } = req.body;
    const number = created.number + drafts.size;
    const [filename] = Object.keys(initial_files ?? {});
    const draft = {
      ...created,
      number,
      title,
      head_branch,
      html_url: created.html_url.replace(/\d+$/, String(number)),
      head_sha: `revision-${number}`,
      changed_files: filename ? 1 : 0,
    };
    drafts.set(number, { draft, filename });
    return respond(req, draft);
  }).as("createSession");

  cy.intercept(
    { method: "GET", pathname: /^\/api\/git\/pulls\/\d+$/ },
    (req) => {
      const number = Number(new URL(req.url).pathname.split("/").at(-1));
      if (drafts.has(number)) req.reply({ body: drafts.get(number).draft });
    },
  ).as("draftDetails");
  cy.intercept("GET", "/api/git/pulls/*/files", (req) => {
    const number = Number(new URL(req.url).pathname.split("/").at(-2));
    if (!drafts.has(number)) return;
    const { filename } = drafts.get(number);
    if (!filename) return req.reply({ fixture: "git/files-empty.json" });
    req.reply({ body: { files: [{ ...addedFile, filename }] } });
  });
  cy.intercept({ method: "GET", pathname: "/api/git/file" }, (req) => {
    const file = [...drafts.values()].find(
      ({ draft }) => draft.head_sha === req.query.ref,
    );
    if (!file?.filename) return;
    expect(req.query.path).to.equal(file.filename);
    req.reply({ body: { ...emptyFile, path: file.filename } });
  }).as("initialFile");
}
