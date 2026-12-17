import {
  showChangedFiles,
  showEmptyChanges,
  showPartialChanges,
  retryChangesInline,
  retryChangesInDrawer,
  refreshChangesAfterSave,
  openChangedFile,
  leaveDiffFromChanges,
  promoteSchemaTab,
  distinguishCatalogTabs,
  navigateTabs,
  revealActiveTab,
  deleteFocusedTab,
  closeFileTabs,
  closeFinalTab,
  restoreSessionTabs,
  preserveRefreshedTabs,
  inspectModifiedDiff,
  inspectAddedDiff,
  inspectDeletedDiff,
  showEmptyDiff,
  showMissingPatch,
  showUnavailableDiff,
  retryFailedDiff,
  linkGitLabDiff,
  linkForgejoDiff,
} from "./cases/files-list/index.js";

describe("Files list", () => {
  describe("Changes drawer", () => {
    it("shows all four change statuses, paths, line counts and the PR total", () =>
      showChangedFiles());
    it("opens Files automatically for an empty session and shows an empty Changes list", () =>
      showEmptyChanges());
    it("opens Changes from chat and warns when the broker returns only part of the list", () =>
      showPartialChanges());
    it("retries a failed changes request while the drawer is closed", () =>
      retryChangesInline());
    it("shows loading and retries a failed request inside the drawer", () =>
      retryChangesInDrawer());
    it("refreshes the changed lines after saving to a new commit", () =>
      refreshChangesAfterSave());
    it("reopens a closed path from Changes in a normal file tab", () =>
      openChangedFile());
    it("returns to the normal file when its change is selected from a saved diff", () =>
      leaveDiffFromChanges());
  });

  describe("Tabs", () => {
    it("promotes only the first schema match and preserves the remaining PR order", () =>
      promoteSchemaTab());
    it("keeps same-named files independent and reselects an edited path without duplicating it", () =>
      distinguishCatalogTabs());
    it("moves selection and focus with arrows, wraparound, Home and End", () =>
      navigateTabs());
    it("scrolls an overflowing tab strip to files selected from Changes", () =>
      revealActiveTab());
    it("closes the focused tab with Delete and transfers focus to its neighbour", () =>
      deleteFocusedTab());
    it("keeps the active tab when closing another and selects the nearest remaining neighbour", () =>
      closeFileTabs());
    it("opens the drawer, focuses its toggle and shows the empty workspace after the final close", () =>
      closeFinalTab());
    it("keeps selection and manual closes separate across session switches", () =>
      restoreSessionTabs());
    it("keeps the selected tab and manual closes through metadata and changed-file refreshes", () =>
      preserveRefreshedTabs());
  });

  describe("Saved PR diff", () => {
    it("shows committed additions and deletions without losing unsaved edits", () =>
      inspectModifiedDiff());
    it("shows only new line numbers for an added file", () =>
      inspectAddedDiff());
    it("reads deleted content from the base revision and returns to a read-only file", () =>
      inspectDeletedDiff());
    it("shows the empty state for a rename with an empty patch", () =>
      showEmptyDiff());
    it("handles an omitted patch without displaying diff rows", () =>
      showMissingPatch());
    it("offers the GitHub PR files link when no text patch is available", () =>
      showUnavailableDiff());
    it("shows loading and retries a failed patch request for the same path", () =>
      retryFailedDiff());
    it("links to the GitLab merge request diffs page", () => linkGitLabDiff());
    it("links to the Forgejo pull request files page", () => linkForgejoDiff());
  });
});
