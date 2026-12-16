// Export file list scenarios for the Cypress entry point.
export {
  showChangedFiles,
  showEmptyChanges,
  showPartialChanges,
  retryChangesInline,
  retryChangesInDrawer,
  refreshChangesAfterSave,
  openChangedFile,
  leaveDiffFromChanges,
} from "./changes.js";
export {
  promoteSchemaTab,
  distinguishCatalogTabs,
  navigateTabs,
  revealActiveTab,
  deleteFocusedTab,
  closeFileTabs,
  closeFinalTab,
  restoreSessionTabs,
  preserveRefreshedTabs,
} from "./tabs.js";
export {
  inspectModifiedDiff,
  inspectAddedDiff,
  inspectDeletedDiff,
  showEmptyDiff,
  showMissingPatch,
  showUnavailableDiff,
  retryFailedDiff,
  linkGitLabDiff,
  linkForgejoDiff,
} from "./diff.js";
