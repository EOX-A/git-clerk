import {
  toggleEditor,
  resizeByPointer,
  resizeByKeyboard,
  collapseNarrowSplit,
  exchangeUpdates,
  toggleLoader,
  ignoreUntrustedMessages,
  ignoreClosedFrame,
  inspectReadOnly,
  preservePublishedPreview,
} from "./cases/file-preview/index.js";

describe("File preview", () => {
  describe("Preview layout and messages", () => {
    it("opens in Preview and switches between Editor and Source before returning focus", () =>
      toggleEditor());
    it("drags the split from 40% and clamps pointer movement to 25–75%", () =>
      resizeByPointer());
    it("resizes in five percent steps and respects Home, End and both limits", () =>
      resizeByKeyboard());
    it("shows one pane below 620 px and restores the split at 620 px", () =>
      collapseNarrowSplit());
    it("exchanges edits and undo and redo state with the active preview", () =>
      exchangeUpdates());
    it("shows and clears the loader on request from the preview", () =>
      toggleLoader());
    it("ignores the wrong origin and same-origin messages from another window", () =>
      ignoreUntrustedMessages());
    it("rejects messages from a closed preview after reopening the file", () =>
      ignoreClosedFrame());
    it("marks the preview read-only and rejects attempted edits", () =>
      inspectReadOnly());
    it("keeps the draft iframe mounted through publication and delayed schema loading", () =>
      preservePublishedPreview());
  });
});
