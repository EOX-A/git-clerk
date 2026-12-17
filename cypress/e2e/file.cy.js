import {
  openSourceFiles,
  editCatalogue,
  inspectFileDetails,
  inspectReadOnly,
  saveWithControl,
  saveWithCommand,
  preventDuplicateSave,
  navigateHistory,
  useHistoryShortcuts,
  openNarrative,
  preserveLineEndings,
  removeFinalNewline,
  addFinalNewline,
  showBinary,
  showInvalidEncoding,
  showOversized,
  editConfiguredFields,
  saveMarkdownField,
  rejectMalformedJson,
  rejectMissingName,
  correctInvalidSource,
  correctInvalidForm,
  retryFailedSchema,
  cancelClose,
  discardOnClose,
  saveOnClose,
  retainAcrossSessions,
  rejectStaleSave,
  retryFailedSave,
  refreshCleanFile,
  preserveInFlightEdit,
  editPublishedFile,
} from "./cases/file/index.js";

describe("File", () => {
  describe("Editor and source", () => {
    it("opens text, Markdown and unknown formats in Source", () =>
      openSourceFiles());
    it("round-trips a JSON edit through Source and Editor and saves the form", () =>
      editCatalogue());
    it("shows path and byte size, copies the full path and links to the active revision", () =>
      inspectFileDetails());
    it("shows read-only access and prevents saves without push permission", () =>
      inspectReadOnly());
    it("saves changes with Ctrl+S and skips unchanged text", () =>
      saveWithControl());
    it("saves changes with Cmd+S and skips unchanged text", () =>
      saveWithCommand());
    it("ignores additional save shortcuts while a button save is pending", () =>
      preventDuplicateSave());
    it("keeps separate undo and redo histories across tabs and session switches", () =>
      navigateHistory());
    it("supports Control and Command undo and redo shortcuts", () =>
      useHistoryShortcuts());
    it("keeps a CRLF narrative clean after preview normalization and mode switches", () =>
      openNarrative());
    it("preserves CRLF and the final newline when editing text", () =>
      preserveLineEndings());
    it("saves an intentional removal of a final newline", () =>
      removeFinalNewline());
    it("saves an intentional addition of a final newline", () =>
      addFinalNewline());
    it("explains binary content and links to the repository", () =>
      showBinary());
    it("explains invalid UTF-8 and links to the repository", () =>
      showInvalidEncoding());
    it("explains the text size limit and links to the repository", () =>
      showOversized());
  });

  describe("Schema validation", () => {
    it("loads a custom field and enum options from the session revision", () =>
      editConfiguredFields());
    it("saves the Story field as raw Markdown", () => saveMarkdownField());
    it("rejects malformed JSON in Source and Editor without losing text", () =>
      rejectMalformedJson());
    it("rejects a missing required property in both modes", () =>
      rejectMissingName());
    it("identifies an invalid field in Source and saves the correction", () =>
      correctInvalidSource());
    it("returns to the invalid form field and saves the correction", () =>
      correctInvalidForm());
    it("protects local edits during schema failure and validates after Retry", () =>
      retryFailedSchema());
  });

  describe("Unsaved changes and recovery", () => {
    it("keeps the unsaved tab and sidebar indicator on Cancel", () =>
      cancelClose());
    it("discards the draft and reopens the original file without publishing", () =>
      discardOnClose());
    it("saves the draft once before closing and reopens the committed text", () =>
      saveOnClose());
    it("warns on unload even in another session and restores the draft on return", () =>
      retainAcrossSessions());
    it("rejects a stale blob before publication and keeps the local draft", () =>
      rejectStaleSave());
    it("keeps the tab open after a failed publish and saves on retry", () =>
      retryFailedSave());
    it("loads a remote commit into a clean file and resets undo history", () =>
      refreshCleanFile());
    it("preserves edits made while a remote file refresh is in flight", () =>
      preserveInFlightEdit());
    it("saves an immediate edit using the blob confirmed by AI publication", () =>
      editPublishedFile());
  });
});
