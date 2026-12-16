import {
  editUnsavedText,
  editRepositoryStory,
  preserveOtherDrafts,
  clarifyLocalEdit,
  publishCleanEdit,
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
});
