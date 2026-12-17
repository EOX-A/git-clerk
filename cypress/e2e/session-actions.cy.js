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
  editAsCollaborator,
  inspectClosedSession,
  inspectPublishedSession,
  inspectNonSessionBranch,
  inspectWithoutPush,
  submitCustomMessage,
  submitExistingDescription,
  submitMissingDescription,
  blockEmptyReview,
  blockUnsavedReview,
  blockPendingChecks,
  blockFailedChecks,
  blockRequestedChanges,
  prioritiseRequestedChanges,
  recheckOwnership,
  recheckEligibility,
  loadDirectSession,
  ignoreLateSession,
  pollVisibleSession,
  skipHiddenRefresh,
  skipBusyRefresh,
  preserveFailedRefresh,
  refreshPermissions,
  retryExpiredSession,
  retryDeniedSession,
  retryMissingSession,
  retryRateLimitedSession,
  retryBrokerOutage,
  retryMissingRepository,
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

  describe("Permissions and review", () => {
    it("lets a collaborator save files and use chat while reserving management for the owner", () =>
      editAsCollaborator());
    it("keeps files and chat read-only on a closed session", () =>
      inspectClosedSession());
    it("keeps files and chat read-only on a published session", () =>
      inspectPublishedSession());
    it("keeps files and chat read-only outside session branches", () =>
      inspectNonSessionBranch());
    it("keeps files and chat read-only without repository push access", () =>
      inspectWithoutPush());
    it("replaces the description with an attributed review message", () =>
      submitCustomMessage());
    it("preserves the existing description when no message is supplied", () =>
      submitExistingDescription());
    it("supplies a review summary when the PR has no description", () =>
      submitMissingDescription());
    it("hides submission when no files changed", () => blockEmptyReview());
    it("blocks submission until local edits are undone", () =>
      blockUnsavedReview());
    it("blocks submission while checks are running", () =>
      blockPendingChecks());
    it("blocks submission when checks fail", () => blockFailedChecks());
    it("blocks review even with passing checks when changes were requested", () =>
      blockRequestedChanges());
    it("shows requested changes ahead of a failed check", () =>
      prioritiseRequestedChanges());
    it("stops submission if ownership changes during confirmation", () =>
      recheckOwnership());
    it("stops submission if checks fail during confirmation", () =>
      recheckEligibility());
  });

  describe("Refresh and failures", () => {
    it("loads fresh details on a direct link instead of using the sidebar summary", () =>
      loadDirectSession());
    it("keeps the new workspace active when the previous PR response arrives late", () =>
      ignoreLateSession());
    it("polls visible drafts and open PRs every 30 seconds and refreshes on focus", () =>
      pollVisibleSession());
    it("skips polling and focus events while hidden and resumes when visible", () =>
      skipHiddenRefresh());
    it("avoids overlapping requests and stops refreshing after the session closes", () =>
      skipBusyRefresh());
    it("preserves chat, the selected tab and unsaved edits through a failed refresh and Retry", () =>
      preserveFailedRefresh());
    it("updates management and editing permissions while the workspace is open", () =>
      refreshPermissions());
    it("explains an expired login and retries the session after a 401", () =>
      retryExpiredSession());
    it("shows access guidance and retries a denied session after a 403", () =>
      retryDeniedSession());
    it("reports a missing PR and retries its details after a 404", () =>
      retryMissingSession());
    it("shows rate-limit guidance and retries after a 429", () =>
      retryRateLimitedSession());
    it("recovers from a broker outage after a 503", () => retryBrokerOutage());
    it("distinguishes a missing broker repository from a missing session", () =>
      retryMissingRepository());
  });
});
