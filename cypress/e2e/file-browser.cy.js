import {
  browseFolders,
  preserveExpandedFolders,
  retryRoot,
  retryFolder,
  ignoreOlderDirectory,
  openTreeFile,
  openFolderMenu,
  navigateFileMenu,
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
});
