import {
  showSessionDetails,
  copyBranch,
  copyBranchWithFallback,
  reportCopyFailure,
  renameFromTopbar,
  renameFromSidebar,
  cancelSessionActions,
  deleteSession,
  renameAnotherSession,
} from "./cases/session-actions/index.js";

describe("Session actions", () => {
  describe("Session details and actions", () => {
    it("shows PR metadata and links to the session and its checks", () =>
      showSessionDetails());
    it("copies the branch and clears the button and toast feedback", () =>
      copyBranch());
    it("uses the selected branch text when the Clipboard API rejects the write", () =>
      copyBranchWithFallback());
    it("offers manual copying when both clipboard methods fail", () =>
      reportCopyFailure());
    it("rejects blank and unchanged titles and trims a valid top bar rename", () =>
      renameFromTopbar());
    it("updates the active heading and row after a sidebar rename", () =>
      renameFromSidebar());
    it("cancels rename and deletion without writing", () =>
      cancelSessionActions());
    it("requests branch deletion and shows the owned session as closed", () =>
      deleteSession());
    it("renames only the selected sidebar PR while keeping the current session open", () =>
      renameAnotherSession());
  });
});
