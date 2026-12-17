import {
  sessionRoutes,
  basePath,
  resizeSidebar,
  chatLayout,
  dragChat,
  mobileChanges,
  mobileSidebar,
  nativeUndo,
  keyboardMenu,
  keyboardDialog,
  loadingStates,
  toastLifetime,
  standalone,
  delayedHost,
  absentHost,
  hostTheme,
  changeAccount,
  scopedDraft,
  providerLinks,
  mismatchLink,
} from "./cases/workspace/index.js";
describe("Workspace", () => {
  describe("Navigation and layout", () => {
    it("navigates directly, back, forward and home and redirects unknown routes", () =>
      sessionRoutes());
    it("keeps session links and New session within the configured base path", () =>
      basePath());
    it("resizes and resets the sidebar, preserving the selected width across navigation", () =>
      resizeSidebar());
    it("preserves the draft, attachment and reading position through chat layout changes", () =>
      chatLayout());
    it("moves and resizes floating chat within the available workspace", () =>
      dragChat());
    it("opens mobile changes, preserves edits and ignores save shortcuts from hidden files", () =>
      mobileChanges());
    it("opens the mobile sidebar and restores desktop navigation after resizing", () =>
      mobileSidebar());
    it("leaves native undo available to file name inputs and open dialogs", () =>
      nativeUndo());
  });
  describe("Accessibility and feedback", () => {
    it("traverses file tabs and menu items and restores focus on Escape", () =>
      keyboardMenu());
    it("navigates the account dialog and returns focus to the trigger with Escape", () =>
      keyboardDialog());
    it("checks reduced-motion loading placeholders and streaming progress", () =>
      loadingStates());
    it("pauses notification expiry on hover and focus and supports manual dismissal", () =>
      toastLifetime());
  });
  describe("Luigi and Git providers", () => {
    it("falls back to the standalone profile and switches themes without a host response", () =>
      standalone());
    it("applies delayed host context to an embedded standalone session", () =>
      delayedHost());
    it("falls back when the iframe receives no context", () => absentHost());
    it("follows host and automatic system themes", () => hostTheme());
    it("updates sidebar ownership, chat history, file drafts and write attribution after a profile change", () =>
      changeAccount());
    it("prevents another account from opening an in-memory temporary draft", () =>
      scopedDraft());
    it("checks GitHub, GitLab and Forgejo destinations without navigating offsite", () =>
      providerLinks());
    it("hides mismatched external PR links while keeping the in-app route available", () =>
      mismatchLink());
  });
});
