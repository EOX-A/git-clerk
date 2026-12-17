import {
  editUnsavedText,
  editRepositoryStory,
  preserveOtherDrafts,
  clarifyLocalEdit,
  publishCleanEdit,
  showDefaultComposer,
  suggestCatalogue,
  suggestNarrative,
  rejectEmpty,
  sendWithEnter,
  sendSelectedModel,
  limitPromptText,
  limitPromptTotal,
  preventRepeatSend,
  blockReadOnly,
  blockClosedSession,
  blockDuringSave,
  blockDuringCreation,
  streamNarrative,
  streamCatalogue,
  fallbackTitle,
  streamToolActivity,
  receiveJson,
  renderClarification,
  sanitizeReply,
  stopGeneration,
  stopPreparation,
  rejectIncomplete,
  rejectTruncated,
  rejectRefusal,
  rejectRunError,
  rejectInterrupted,
  recoverInvalid,
  recoverValidation,
  recoverRateLimit,
  recoverServerError,
  showWelcome,
  preserveConversation,
  reloadConversation,
  deploymentHistory,
  scrollConversation,
} from "./cases/chat/index.js";

describe("Chat", () => {
  describe("Editor context", () => {
    it("uses the unsaved version and makes the AI edit undoable before manual save", () =>
      editUnsavedText());
    it("targets an unchanged Markdown file and uses its edited text on the next turn", () =>
      editRepositoryStory());
    it("sends dirty tabs, preserves unmentioned buffers and previews additional paths", () =>
      preserveOtherDrafts());
    it("leaves local text intact when the assistant asks a question", () =>
      clarifyLocalEdit());
    it("keeps automatic publishing for clean PR edits", () =>
      publishCleanEdit());
  });

  describe("Composer", () => {
    it("shows the generic starter without model or attachment controls", () =>
      showDefaultComposer());
    it("fills the OSC starter from a suggestion without sending", () =>
      suggestCatalogue());
    it("fills the narrative starter from a suggestion without sending", () =>
      suggestNarrative());
    it("keeps Send disabled for blank messages even with an attachment", () =>
      rejectEmpty());
    it("preserves Shift+Enter, ignores IME Enter and sends once on plain Enter", () =>
      sendWithEnter());
    it("sends the configured model value from the button and omits it for Auto", () =>
      sendSelectedModel());
    it("accepts 400 formatted non-URL characters and retains an overlong draft", () =>
      limitPromptText());
    it("accepts a 1000-character formatted URL prompt and rejects 1001", () =>
      limitPromptTotal());
    it("blocks rapid repeat sends and preserves the next prompt while busy", () =>
      preventRepeatSend());
    it("blocks the starter and hides the session composer without push permission", () =>
      blockReadOnly());
    it("replaces the composer with a notice in a closed session", () =>
      blockClosedSession());
    it("keeps the prompt and resumes sending after a file save", () =>
      blockDuringSave());
    it("keeps the prompt and resumes sending after a tree operation", () =>
      blockDuringCreation());
  });

  describe("Generation", () => {
    it("streams Markdown into the temporary preview while the session title is pending", () =>
      streamNarrative());
    it("creates separate OSC tabs as each JSON file arrives", () =>
      streamCatalogue());
    it("uses the draft title when the parallel naming request fails", () =>
      fallbackTitle());
    it("tracks overlapping tools and decodes fragmented Unicode and fenced JSON", () =>
      streamToolActivity());
    it("handles a non-streaming JSON reply without starting publication", () =>
      receiveJson());
    it("renders a clarification with lists, tables, links and copyable collapsible code", () =>
      renderClarification());
    it("keeps HTML inactive and rejects unsafe links and external images", () =>
      sanitizeReply());
    it("ignores late content and a completed draft after Stop", () =>
      stopGeneration());
    it("stops during editor preparation before a delayed file can change", () =>
      stopPreparation());
    it("discards a draft without a successful final event", () =>
      rejectIncomplete());
    it("reports a truncated event without saving", () => rejectTruncated());
    it("rejects a refused draft even after a successful transport finish", () =>
      rejectRefusal());
    it("does not publish after a run error", () => rejectRunError());
    it("does not publish after an unsuccessful finish", () =>
      rejectInterrupted());
    it("shows HTTP 400 detail and accepts a corrected prompt", () =>
      recoverInvalid());
    it("shows each HTTP 422 validation message and allows retry", () =>
      recoverValidation());
    it("shows HTTP 429 rate-limit guidance and allows retry", () =>
      recoverRateLimit());
    it("reports a non-JSON server error and allows retry", () =>
      recoverServerError());
  });
  describe("Conversation history", () => {
    it("shows the PR summary and replaces it with the actual conversation", () =>
      showWelcome());
    it("retains turns through metadata refresh and navigation while isolating another session", () =>
      preserveConversation());
    it("starts fresh after reload and excludes the welcome card from model history", () =>
      reloadConversation());
    it("starts with clean history when the deployment changes repository or preset", () =>
      deploymentHistory());
    it("follows streaming output until the reader scrolls up and warns only during unfinished work", () =>
      scrollConversation());
  });
});
