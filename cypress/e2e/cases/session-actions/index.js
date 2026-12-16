// Export session action scenarios for the Cypress entry point.
export {
  showSessionDetails,
  copyBranch,
  copyBranchWithFallback,
  reportCopyFailure,
  renameFromTopbar,
  renameFromSidebar,
  cancelSessionActions,
  deleteSession,
  renameAnotherSession,
} from "./actions.js";
