import {
  showSessionList,
  showEmptySessionList,
  retrySessionList,
  switchSessionScope,
  filterByStatus,
  sortSessions,
  preserveFilters,
  retryNextPage,
  createDuringPagination,
  createBlankSession,
  createBlankNarrative,
  cancelNarrative,
  returnFromManualForm,
  validateSessionName,
  createSameTitleTwice,
  guardPendingCreation,
  recoverLostCreation,
  retryDraftDetails,
  showChatOnly,
  showManualOnly,
  showDisabledStarter,
  blockReadOnlyCreation,
  resumeTemporaryDraft,
  publishTemporaryDraft,
  reloadTemporaryDraft,
} from "./cases/sessions/index.js";

describe("Sessions", () => {
  describe("Listing and filtering", () => {
    it("shows loading, then the session title, number, creator and status", () =>
      showSessionList());
    it("shows the empty state when the repository has no sessions", () =>
      showEmptySessionList());
    it("recovers from a failed first page", () => retrySessionList());
    it("recognises broker-created branches and switches between My and All sessions", () =>
      switchSessionScope());
    it("combines status filters and updates counts by scope and page", () =>
      filterByStatus());
    it("sorts by activity, number, title and status and clears filters", () =>
      sortSessions());
    it("keeps scope, status and sort across navigation and sidebar collapse", () =>
      preserveFilters());
    it("retains the first page on error and retries only the missing page without duplicates", () =>
      retryNextPage());
    it("keeps a newly created session when an older page arrives late", () =>
      createDuringPagination());
  });

  describe("Manual creation", () => {
    it("creates a single draft, opens it and selects it in the sidebar", () =>
      createBlankSession());
    it("opens a named empty Markdown file with chat minimised", () =>
      createBlankNarrative());
    it("cancels narrative creation and returns focus without writing", () =>
      cancelNarrative());
    it("returns to the starter from the inline form and a direct manual URL", () =>
      returnFromManualForm());
    it("rejects blank names, enforces the 256-character limit and trims titles", () =>
      validateSessionName());
    it("creates distinct branches and sidebar entries for identical titles", () =>
      createSameTitleTwice());
    it("blocks repeated submission and navigation while creation is pending", () =>
      guardPendingCreation());
    it("recovers a lost creation response by branch without another POST", () =>
      recoverLostCreation());
    it("retries the draft detail read without creating a second PR", () =>
      retryDraftDetails());
    it("hides manual creation when only chat is enabled", () => showChatOnly());
    it("opens the name form directly when only manual creation is enabled", () =>
      showManualOnly());
    it("shows the disabled notice when both entry points are off", () =>
      showDisabledStarter());
    it("blocks creation in a read-only repository, including direct manual URLs", () =>
      blockReadOnlyCreation());
  });

  describe("Temporary AI sessions", () => {
    it("keeps the same draft URL and progress when returning to a renamed draft", () =>
      resumeTemporaryDraft());
    it("replaces the running, unsaved draft with one numbered session after publication", () =>
      publishTemporaryDraft());
    it("returns to an empty composer when a temporary draft URL is reloaded", () =>
      reloadTemporaryDraft());
  });
});
