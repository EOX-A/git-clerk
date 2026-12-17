import {
  createDraft,
  publishNarrative,
  disablePublishing,
  lockPublication,
  followUpAfterEdit,
  reconcileCreation,
  reconcileCommit,
  retryWrite,
  rejectEmptyDraft,
  rejectPaths,
  rejectSimulation,
  rejectConfirmation,
  stopFiles,
  previewCard,
  compareTurns,
  paginateDiff,
  diffFallbacks,
  missingRevision,
} from "./cases/chat-publishing/index.js";
describe("Chat publishing", () => {
  describe("Create and update drafts", () => {
    it("creates one attributed draft with complete files and confirms the session and provider links", () =>
      createDraft());
    it("keeps the narrative preview and filename through manual creation and a follow-up update", () =>
      publishNarrative());
    it("leaves generated files unpublished when publishing is disabled", () =>
      disablePublishing());
    it("locks the editor and removes Stop during a branch write", () =>
      lockPublication());
    it("sends the latest manual save and earlier turns to AI without rewriting unrelated files", () =>
      followUpAfterEdit());
  });
  describe("Confirmation and retries", () => {
    it("recovers the created draft by its branch after losing the creation response", () =>
      reconcileCreation());
    it("reconciles an uncertain commit only when every file matches without writing twice", () =>
      reconcileCommit());
    it("retries a rejected write on the original branch without regenerating", () =>
      retryWrite());
    it("rejects an empty draft before contacting the broker", () =>
      rejectEmptyDraft());
    it("rejects absolute paths, traversal and empty or backslash-separated components", () =>
      rejectPaths());
    it("never reports a simulated broker write as saved", () =>
      rejectSimulation());
    it("rejects a different PR number or an unverified commit SHA", () =>
      rejectConfirmation());
    it("keeps interrupted file output distinct from saved files", () =>
      stopFiles());
  });
  describe("Changes from each message", () => {
    it("expands and collapses a long file preview with its full path and truncation notice", () =>
      previewCard());
    it("preserves the original six catalogue files and isolates the next one-file diff", () =>
      compareTurns());
    it("retries the previous revision and reveals the next 200 lines on demand", () =>
      paginateDiff());
    it("distinguishes missing paths, empty additions, identical text and unreadable revisions", () =>
      diffFallbacks());
    it("reports an unavailable pre-save revision", () => missingRevision());
  });
});
