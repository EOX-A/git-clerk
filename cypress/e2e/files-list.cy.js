import {
  showChangedFiles,
  showEmptyChanges,
  showPartialChanges,
  retryChangesInline,
  retryChangesInDrawer,
  refreshChangesAfterSave,
  openChangedFile,
  leaveDiffFromChanges,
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
});
