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
  syncNarrative,
  syncCatalogue,
  repairPreview,
  previewImage,
  previewAudio,
  previewVideo,
  scrollPdf,
  zoomPdf,
  rejectCorruptPdf,
  reportPageError,
  switchMedia,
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

  describe("Narratives and media", () => {
    it("saves preview edits as Markdown and sends form edits back to the narrative", () =>
      syncNarrative());
    it("synchronizes JSON across the preview, form and source before saving", () =>
      syncCatalogue());
    it("hides the preview for invalid JSON and restores it with the repaired data", () =>
      repairPreview());
    it("decodes a repository image in the built-in viewer", () =>
      previewImage());
    it("loads audio metadata and native playback controls", () =>
      previewAudio());
    it("loads video dimensions and inline playback controls", () =>
      previewVideo());
    it("renders a PDF and tracks the current page while scrolling both ways", () =>
      scrollPdf());
    it("changes the page size and disables zoom controls at 10% and 2500%", () =>
      zoomPdf());
    it("shows an error instead of controls for a corrupt PDF", () =>
      rejectCorruptPdf());
    it("reports a failed PDF page without losing the next page", () =>
      reportPageError());
    it("keeps the latest media visible when an earlier PDF read finishes late", () =>
      switchMedia());
  });
});
