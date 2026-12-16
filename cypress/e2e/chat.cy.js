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
});
