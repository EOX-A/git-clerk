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
});
