import {
  browseFolders,
  preserveExpandedFolders,
  retryRoot,
  retryFolder,
  ignoreOlderDirectory,
  openTreeFile,
  openFolderMenu,
  navigateFileMenu,
  createRootFile,
  createNestedFile,
  cancelInlineEdit,
  cancelByCollapse,
  rejectLocalNames,
  rejectRemoteName,
  renameTextFile,
  preserveUnverifiedOriginal,
  recoverFailedRemoval,
  cancelDeletion,
  deleteFile,
  protectUnsavedFile,
  protectChangedFile,
  hideReadOnlyActions,
} from "./cases/file-browser/index.js";

describe("File browser", () => {
  describe("Repository tree", () => {
    it("sorts folders first and loads children only on first expansion", () =>
      browseFolders());
    it("refreshes expanded folders at the new revision after saving", () =>
      preserveExpandedFolders());
    it("retries a failed repository root load", () => retryRoot());
    it("retries only the failed folder and keeps its siblings visible", () =>
      retryFolder());
    it("ignores a late folder response from the previous revision", () =>
      ignoreOlderDirectory());
    it("opens an existing file and distinguishes active, open and modified rows", () =>
      openTreeFile());
    it("opens a folder menu on right-click and dismisses it on an outside click", () =>
      openFolderMenu());
    it("navigates the file menu by keyboard and restores focus on Escape", () =>
      navigateFileMenu());
  });

  describe("File operations", () => {
    it("creates and opens an empty file in the repository root", () =>
      createRootFile());
    it("creates a nested file with spaces and Unicode in its name", () =>
      createNestedFile());
    it("cancels inline creation and rename with Escape", () =>
      cancelInlineEdit());
    it("cancels a nested creation when its parent collapses", () =>
      cancelByCollapse());
    it("rejects invalid names and duplicate siblings before checking the branch", () =>
      rejectLocalNames());
    it("blocks a path already occupied on the live branch", () =>
      rejectRemoteName());
    it("verifies the text copy before removing the original and replacing its tab", () =>
      renameTextFile());
    it("keeps the original when the copy fails verification", () =>
      preserveUnverifiedOriginal());
    it("exposes both paths when deletion fails after copying", () =>
      recoverFailedRemoval());
    it("cancels deletion without changing the selected file", () =>
      cancelDeletion());
    it("deletes a confirmed file and refreshes tabs, tree and Changes", () =>
      deleteFile());
    it("blocks rename and deletion without losing unsaved edits", () =>
      protectUnsavedFile());
    it("blocks rename and deletion when the remote blob changed", () =>
      protectChangedFile());
    it("hides file actions in a read-only repository", () =>
      hideReadOnlyActions());
  });
});
