// Export file editor scenarios for the Cypress entry point.
export {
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
} from "./editing.js";
export {
  editConfiguredFields,
  saveMarkdownField,
  rejectMalformedJson,
  rejectMissingName,
  correctInvalidSource,
  correctInvalidForm,
  retryFailedSchema,
} from "./validation.js";
export {
  cancelClose,
  discardOnClose,
  saveOnClose,
  retainAcrossSessions,
  rejectStaleSave,
  retryFailedSave,
  refreshCleanFile,
  preserveInFlightEdit,
  editPublishedFile,
} from "./recovery.js";
