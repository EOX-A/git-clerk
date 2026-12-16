<script setup>
import {
  computed,
  nextTick,
  inject,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  toRef,
  toRefs,
  watch,
} from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from "vue-router";
import {
  fileRepositoryUrl,
  toggleFileMode,
  matchFileSchema,
  matchesFilePath,
  filePreviewAddress,
  formValue,
} from "@/helpers/file-editor.js";
import { previewMediaType } from "@/helpers/media-preview.js";
import { chatContextIncludes, getChatConfig } from "@/helpers/chat-config.js";
import { FileContent, FileDialog, FileToolbar } from "@/components/file";
import useFileDocuments from "@/helpers/use-file-documents.js";
import {
  branchFilePath,
  createFileInSession,
  getSessionFiles,
  removeFileFromSession,
  renameFileInSession,
} from "@/api/index.js";
import {
  changedFileTabs,
  handleFileHistoryShortcut,
  closeFileTab,
  fileDirectory,
  fileTab,
} from "@/helpers/file-workspace.js";
import useFileWorkspaces from "@/stores/file-workspaces.js";
import FileTabs from "./FileTabs.vue";
import FileDrawer from "./FileDrawer.vue";

const props = defineProps({
  session: { type: Object, default: null },
  draftFiles: { type: Array, default: () => [] },
  publication: { type: Object, default: null },
  active: { type: Boolean, default: true },
  onReveal: { type: Function, default: null },
  onSaved: { type: Function, required: true },
  onDirtyChange: { type: Function, default: null },
  onOperationChange: { type: Function, default: null },
});

const router = useRouter();
const workspace = ref(null);
const workspaces = useFileWorkspaces();
const fileState = workspaces.open(props.session?.number);
const { files, tabs, activeID, drawerOpen, drawerView, initialized } =
  toRefs(fileState);

const loading = ref(false);
const error = ref("");
const incomplete = ref(false);
const fileOperationPending = ref(false);

// Override the session head SHA immediately after local tree mutations while background PR metadata catches up.
const confirmedHead = shallowRef(null);
const fileSession = computed(() => {
  const headSha = confirmedHead.value?.commitSha;
  return headSha && headSha !== props.session?.headSha
    ? { ...props.session, headSha }
    : props.session;
});

// Clear the local head override once the refreshed session moves past all known ancestor commits from the operation.
watch(
  () => props.session?.headSha,
  (headSha) => {
    const confirmed = confirmedHead.value;
    if (
      confirmed &&
      headSha &&
      headSha !== confirmed.commitSha &&
      !confirmed.previous.has(headSha)
    )
      confirmedHead.value = null;
  },
);

const draftFile = computed(() => props.draftFiles.at(-1));
const draftTabs = computed(() => changedFileTabs(props.draftFiles));
const promotedPath = ref(null);
const promotedDocument = shallowRef(null);
const outputTemplate = getChatConfig().preset.outputFile?.replace(/^\//, "");

// Build an in-memory preview document while streaming a new-session AI draft before a PR exists.
const draftDocument = computed(() => {
  const file = draftFile.value;
  const text =
    file?.source ??
    (typeof file?.content === "string"
      ? file.content
      : JSON.stringify(file?.content, null, 2)) ??
    "";
  const meta = file && matchFileSchema(file.path);

  // In-memory drafts contain text; SVG is the supported text-based image.
  const mediaType =
    file && previewMediaType(file.path) === "image/svg+xml"
      ? "image/svg+xml"
      : null;

  let preview = filePreviewAddress(
    meta?.preview,
    mediaType,
    router.options.history.base,
    window.location.href,
  );
  if (file?.source !== undefined) preview = null;

  // Fall back to Source mode while a non-generic JSON schema draft is still incomplete or unparseable.
  if (preview && meta && !meta.generic && !mediaType) {
    try {
      formValue(text, meta);
    } catch {
      preview = null;
    }
  }

  return {
    loaded: true,
    text,
    savedText: text,
    meta,
    mediaType,
    preview,
    mode: preview ? "none" : "source",
    history: [],
    historyIndex: 0,
  };
});

const activePath = computed(() =>
  props.session ? activeID.value : draftFile.value?.path,
);

// Naming a single configured output can change its path, but it is still the same preview.
const contentKey = computed(() => {
  const streamedPath = props.session
    ? promotedPath.value
    : draftFile.value?.path;
  return streamedPath &&
    streamedPath === activePath.value &&
    outputTemplate &&
    matchesFilePath(streamedPath, outputTemplate)
    ? outputTemplate
    : activePath.value;
});

const openedPaths = computed(() => tabs.value.map((tab) => tab.path));
const snackbar = inject("set-snackbar");

const {
  documents,
  dirtyPaths,
  loadMethod,
  applyPublicationMethod,
  changeMethod,
  historyMethod,
  saveMethod,
  forgetMethod,
} = useFileDocuments(
  fileSession,
  files,
  props.onSaved,
  snackbar,
  toRef(props, "publication"),
  toRef(fileState, "documents"),
);

const canMutateFiles = computed(
  () =>
    props.active &&
    props.session?.canEdit &&
    !Object.values(documents.value).some((doc) => doc.saving),
);

const editorDocument = computed(() => documents.value[activePath.value]);
const showingDraft = computed(
  () =>
    !props.session ||
    (activePath.value === promotedPath.value &&
      Boolean(promotedDocument.value)),
);
const activeDocument = computed(() =>
  !props.session
    ? draftDocument.value
    : showingDraft.value
      ? promotedDocument.value
      : editorDocument.value,
);

// Release the promoted in-memory draft once the real session document finishes loading its schema metadata.
watch(
  () => [
    activePath.value,
    editorDocument.value?.loaded,
    editorDocument.value?.error,
  ],
  ([path, loaded, failed]) => {
    if (path !== promotedPath.value || loaded || failed)
      promotedDocument.value = null;
  },
);

const activeChange = computed(
  () => files.value.find((file) => file.path === activePath.value) || null,
);

const pending = ref(null);
const savingDialog = ref(false);
const validation = ref([]);
/**
 * Resolve and clear the active unsaved-changes confirmation dialog promise
 * so awaiting tab-close callers can resume or abort.
 *
 * @param {boolean} result - True to proceed with closing the tab, false to cancel.
 * @returns {void}
 */
const finishDialogMethod = (result) => {
  const resolve = pending.value?.resolve;
  pending.value = null;
  resolve?.(result);
};

/**
 * Prompt the user with a Save/Discard/Cancel dialog when closing a dirty file tab,
 * revealing the file workspace first if it is currently hidden on mobile layouts.
 *
 * @param {string[]} paths - Workspace-relative file paths with unsaved local edits.
 * @returns {Promise<boolean>} Resolves to true if changes were saved/discarded or none existed, false if cancelled.
 */
const confirmMethod = async (paths) => {
  // Reject overlapping confirmation prompts if a dialog is already open.
  if (pending.value) return Promise.resolve(false);
  if (!paths.length) return Promise.resolve(true);

  // Switch mobile layouts to the Files view so the modal dialog is visible on screen.
  props.onReveal?.();
  await nextTick();

  return new Promise(
    (resolve) => (pending.value = { paths: [...paths], resolve }),
  );
};

const editModes = computed(() => {
  const meta = activeDocument.value?.meta;
  return meta?.schema && !meta.generic ? ["editor", "source"] : ["source"];
});

/**
 * Toggle the file editing pane (Editor/Source) beside or in place of the preview
 * and move keyboard focus into the active editing tab when opened.
 *
 * @returns {Promise<void>}
 */
const togglePaneMethod = async () => {
  const doc = activeDocument.value;
  const mode = doc.mode === "none" ? editModes.value[0] : doc.mode;
  doc.mode = toggleFileMode(doc.mode, mode, doc.preview);

  if (doc.mode !== "none") {
    await nextTick();
    const pane = workspace.value?.querySelector("#file-edit-pane");
    (pane?.querySelector('[aria-selected="true"]') || pane)?.focus();
  }
};

/**
 * Close the editing pane when a preview is active and restore keyboard focus
 * to the toolbar toggle button.
 *
 * @returns {void}
 */
const closePaneMethod = () => {
  workspace.value?.querySelector('[aria-controls="file-edit-pane"]')?.focus();
  activeDocument.value.mode = "none";
};

/**
 * Validate and persist a single open document through the broker, focusing its
 * tab and displaying schema validation errors in a modal when validation fails.
 *
 * @param {string | null} [path=activePath.value] - Relative file path to validate and save.
 * @returns {Promise<boolean>} True when the document was validated and committed, false otherwise.
 */
const saveActiveMethod = async (path = activePath.value) => {
  if (!path || fileOperationPending.value) return false;

  const saved = await saveMethod(path);

  // If offscreen schema validation failed, focus the offending tab and surface the validation modal.
  if (documents.value[path]?.validation.length) {
    activeID.value = path;
    validation.value = documents.value[path].validation;
  }

  return saved;
};

/**
 * Sequentially validate and save all dirty file paths queued in the pending
 * confirmation dialog, aborting the dialog transition on the first failed save.
 *
 * @returns {Promise<void>}
 */
const savePendingMethod = async () => {
  savingDialog.value = true;

  for (const path of pending.value.paths) {
    // Stop immediately if any file fails schema validation or broker commit so unsaved drafts remain intact.
    if (!(await saveActiveMethod(path))) {
      savingDialog.value = false;
      finishDialogMethod(false);
      return;
    }
  }

  savingDialog.value = false;
  finishDialogMethod(true);
};

/**
 * Block in-app route transitions while a tree mutation or file save commit is
 * actively in flight; dirty drafts themselves survive navigation in the workspace store.
 *
 * @returns {boolean} True when navigation is allowed, false while a write is pending.
 */
const guardMethod = () =>
  !fileOperationPending.value &&
  !Object.values(documents.value).some((doc) => doc.saving);

onBeforeRouteLeave(guardMethod);

// Only check the active write guard when navigating to a different session PR.
onBeforeRouteUpdate((to, from) =>
  to.params.sessionNumber !== from.params.sessionNumber ? guardMethod() : true,
);

/**
 * Trigger the native browser unload confirmation prompt when closing or refreshing
 * the page while a file operation is in progress or any open document has unsaved edits.
 *
 * @param {BeforeUnloadEvent} event - Browser beforeunload event.
 * @returns {void}
 */
const unloadMethod = (event) => {
  if (fileOperationPending.value || dirtyPaths.value.length) {
    event.preventDefault();
    event.returnValue = "";
  }
};

/**
 * Apply an undo (`-1`) or redo (`1`) step to the active document when the
 * workspace is editable, loaded, and not showing a diff, deleted file, or modal.
 *
 * @param {-1 | 1} direction - History step direction (`-1` for undo, `1` for redo).
 * @returns {boolean} True if the history step was applied, false when blocked.
 */
const activeHistoryMethod = (direction) => {
  const doc = activeDocument.value;
  if (
    !props.active ||
    !props.session?.canEdit ||
    showingDraft.value ||
    fileOperationPending.value ||
    pending.value ||
    validation.value.length ||
    !doc?.loaded ||
    doc.saving ||
    doc.removed ||
    doc.diff ||
    doc.unavailable ||
    activeChange.value?.status === "removed"
  )
    return false;

  historyMethod(activePath.value, direction);
  return true;
};

/**
 * Intercept global undo/redo keyboard shortcuts when focus is inside the file
 * workspace (excluding open modal dialogs and inline drawer inputs).
 *
 * @param {KeyboardEvent} event - Capture-phase window keydown event.
 * @returns {void}
 */
const historyKeyMethod = (event) => {
  const target = event.target;
  if (
    target !== document.body &&
    target !== document.documentElement &&
    !workspace.value?.contains(target)
  )
    return;

  // Let native input undo/redo work inside dialogs and inline tree rename/create inputs.
  if (target.closest?.("dialog, .file-drawer input, .file-drawer textarea"))
    return;

  handleFileHistoryShortcut(event, activeHistoryMethod);
};

/**
 * Handle Ctrl/Cmd+S keyboard shortcuts to save the active file when the file
 * workspace is visible and no confirmation or validation dialog is open.
 *
 * @param {KeyboardEvent} event - Global window keydown event.
 * @returns {void}
 */
const saveKeyMethod = (event) => {
  // Ignore save shortcuts while the file workspace is hidden behind the mobile Chat view.
  if (!props.active) return;

  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    // Do not trigger another save while an unsaved-changes or schema validation dialog is open.
    if (!pending.value && !validation.value.length) saveActiveMethod();
  }
};
// When the branch head advances, mark dirty documents as remotely changed and update clean ones in place from chat publication data or the broker.
watch(
  [() => fileSession.value?.headSha, () => props.publication],
  () => {
    if (!fileSession.value) return;
    for (const [path, doc] of Object.entries(documents.value)) {
      if (
        !doc.loaded ||
        doc.saving ||
        doc.headSha === fileSession.value.headSha
      )
        continue;

      // Never overwrite a document that has unsaved local edits; flag it as remotely changed instead.
      if (dirtyPaths.value.includes(path)) doc.remoteChanged = true;
      // Reuse verified chat publication contents in place when available before falling back to a broker fetch.
      else if (!applyPublicationMethod(path))
        loadMethod(path, { background: true });
    }
  },
  { immediate: true },
);

// Promote the temporary new-session workspace into the newly created PR's workspace without unmounting the active preview.
watch(
  () => props.session,
  (session, previous) => {
    if (!session || previous) return;
    workspaces.remember(session.number, fileState);
    if (!props.publication) return;

    // Keep the streamed tab and its rendered document while the editor loads schema metadata.
    tabs.value = changedFileTabs(
      Object.keys(props.publication.documents || {}).map(fileTab),
    );
    const file = draftFile.value;
    if (file && Object.hasOwn(props.publication.documents || {}, file.path)) {
      promotedPath.value = file.path;
      promotedDocument.value = draftDocument.value;
    }
    activeID.value = promotedPath.value || tabs.value[0]?.id || null;
  },
);

watch(
  [activePath, () => Boolean(props.session)],
  ([path, saved]) => {
    if (path && saved) loadMethod(path);
  },
  { immediate: true },
);

watch(
  dirtyPaths,
  (paths) => {
    fileState.dirty = paths.length > 0;
    props.onDirtyChange?.(fileState.dirty);
  },
  {
    immediate: true,
  },
);

onMounted(() => {
  window.addEventListener("beforeunload", unloadMethod);
  window.addEventListener("keydown", saveKeyMethod);
  window.addEventListener("keydown", historyKeyMethod, true);
});

let requestID = 0;
let controller;

/**
 * Fetch the session's changed-file list from the Git broker, aborting any older
 * in-flight request and auto-opening initial file tabs once per session mount.
 *
 * @returns {Promise<void>}
 */
const loadChangesMethod = async () => {
  if (!props.session) return;

  // Increment the request counter and abort any superseded changed-files fetch.
  const currentRequest = ++requestID;
  controller?.abort();
  controller = new AbortController();
  loading.value = true;
  error.value = "";

  try {
    const result = await getSessionFiles(props.session, controller.signal);

    // Discard stale responses if another refresh started while this request was in flight.
    if (currentRequest !== requestID) return;

    files.value = result.files;
    incomplete.value = result.incomplete;

    // Auto-open once per session; refreshes preserve the user's closed tabs.
    if (!initialized.value) {
      // A chat file link may have opened a tab while this first request was pending.
      const existing = new Set(tabs.value.map((tab) => tab.id));
      tabs.value = [
        ...tabs.value,
        ...changedFileTabs(result.files).filter((tab) => !existing.has(tab.id)),
      ];
      activeID.value ||= tabs.value[0]?.id || null;
      initialized.value = true;

      // Open the Files drawer automatically when the session has no initial tabs to display.
      if (!tabs.value.length) {
        drawerView.value = "files";
        drawerOpen.value = true;
      }
    }
  } catch {
    if (currentRequest === requestID)
      error.value = "Could not load changed files.";
  } finally {
    if (currentRequest === requestID) loading.value = false;
  }
};

/**
 * Open or focus a file tab for the given path and exit diff mode so selecting
 * a path from the drawer or chat card always shows the standard file view.
 *
 * @param {string} path - Workspace-relative file path to open and activate.
 * @returns {void}
 */
const openFileMethod = (path) => {
  // Always clear diff mode so clicking a path in Changes or Chat opens the normal editor/preview tab.
  if (documents.value[path]) documents.value[path].diff = false;

  const tab = fileTab(path);
  if (!tabs.value.some((item) => item.id === tab.id)) tabs.value.push(tab);
  activeID.value = tab.id;
};

/**
 * Switch the workspace drawer to the Changes tab and open it so external callers
 * (such as the session welcome card) can reveal changed files directly.
 *
 * @returns {void}
 */
const openChangesMethod = () => {
  drawerView.value = "changes";
  drawerOpen.value = true;
};

// Match the preset's extension filter before identifying a file as the chat target.
const chatPath = computed(() => {
  const doc = editorDocument.value;
  const path = activePath.value;
  return path &&
    !doc?.removed &&
    !doc?.unavailable &&
    !doc?.error &&
    chatContextIncludes(path)
    ? path
    : null;
});

const chatNotice = computed(() => {
  if (dirtyPaths.value.some((path) => !chatContextIncludes(path)))
    return "Some unsaved files are excluded by this chat preset. Review suggested edits before saving.";
  if (dirtyPaths.value.length)
    return "Chat uses your unsaved edits. Review the result in the editor before saving.";
  if (
    chatPath.value &&
    !files.value.some((file) => file.path === chatPath.value)
  )
    return `Chat will include ${chatPath.value}. Review suggested edits before saving.`;
  return "";
});

/**
 * Capture the exact buffers submitted to chat. Only apply a completed reply to
 * the same mounted workspace and revision, through the normal undoable editor.
 * @returns {object} File context and a callback for applying local suggestions.
 */
const chatEditorMethod = () => {
  const session = fileSession.value;
  const path = chatPath.value;
  const edits = Object.fromEntries(
    dirtyPaths.value.map((key) => [key, documents.value[key].text]),
  );

  /**
   * Load affected PR documents first, then synchronously record each edit.
   * @param {Array<[string, string]>} entries - File paths and complete replacement text.
   * @param {AbortSignal} signal - Current generation cancellation signal.
   * @returns {Promise<string[]>} Paths updated in the editor.
   */
  const apply = async (entries, signal) => {
    const current = () =>
      workspace.value &&
      fileSession.value?.canEdit &&
      fileSession.value.number === session.number &&
      fileSession.value.branch === session.branch &&
      fileSession.value.headSha === session.headSha;
    if (!current()) return [];
    for (const [key] of entries) {
      signal.throwIfAborted();
      await loadMethod(key);
      if (!current()) return [];
    }
    signal.throwIfAborted();
    const updated = [];
    for (const [key, text] of entries) {
      const doc = documents.value[key];
      if (
        !doc?.loaded ||
        doc.saving ||
        doc.removed ||
        doc.unavailable ||
        doc.error ||
        (Object.hasOwn(edits, key)
          ? doc.text !== edits[key]
          : doc.headSha !== session.headSha || doc.text !== doc.savedText)
      )
        continue;
      changeMethod(key, text);
      if (doc.text !== doc.savedText) {
        openFileMethod(key);
        updated.push(key);
      }
    }
    if (updated.includes(path)) openFileMethod(path);
    return updated;
  };

  return { activePath: path, edits, apply };
};

defineExpose({
  chatEditor: chatEditorMethod,
  chatNotice,
  saving: computed(() =>
    Object.values(documents.value).some((doc) => doc.saving),
  ),
  openFile: openFileMethod,
  openChanges: openChangesMethod,
});

/**
 * Close the file drawer when open and no tree mutation is running, restoring
 * keyboard focus to the toolbar button that controls the drawer.
 *
 * @returns {void}
 */
const closeDrawerMethod = () => {
  if (!drawerOpen.value || fileOperationPending.value) return;

  drawerOpen.value = false;
  workspace.value
    ?.querySelector('[aria-controls="session-file-drawer"]')
    ?.focus();
};

/**
 * Toggle the Files/Changes drawer open or closed, moving focus to the active
 * drawer tab when opened.
 *
 * @returns {Promise<void>}
 */
const toggleDrawerMethod = async () => {
  if (fileOperationPending.value) return;
  if (drawerOpen.value) return closeDrawerMethod();

  drawerOpen.value = true;
  await nextTick();
  workspace.value
    ?.querySelector('.file-drawer [role="tab"][aria-selected="true"]')
    ?.focus();
};

/**
 * Close an open file tab after prompting to save or discard any unsaved edits,
 * forgetting its in-memory document state and opening the drawer if no tabs remain.
 *
 * @param {string} id - Tab identifier (file path) to close.
 * @returns {Promise<void>}
 */
const closeFileMethod = async (id) => {
  if (fileOperationPending.value || documents.value[id]?.saving) return;

  // Ask the user to save or discard if the tab being closed has unsaved edits.
  if (!(await confirmMethod(dirtyPaths.value.includes(id) ? [id] : []))) return;

  forgetMethod(id);
  const result = closeFileTab(tabs.value, activeID.value, id);
  tabs.value = result.tabs;
  activeID.value = result.activeID;

  // Reveal the drawer automatically when the user closes the last open tab.
  if (!tabs.value.length) {
    drawerView.value = files.value.length ? "changes" : "files";
    drawerOpen.value = true;
  }
};

/**
 * Execute a file tree create, rename, or delete operation through the Git broker,
 * advancing `confirmedHead` immediately and reconciling open tabs and document cache.
 *
 * @param {"create" | "rename" | "delete"} action - Tree mutation operation to perform.
 * @param {{ path: string, sha?: string }} entry - Target directory or file entry with its current blob SHA.
 * @param {string} [name] - New file name for `"create"` and `"rename"` operations.
 * @returns {Promise<void>} Resolves after updating tabs and triggering a session refresh, or throws on error.
 */
const fileOperationMethod = async (action, entry, name) => {
  if (!canMutateFiles.value || fileOperationPending.value)
    throw new Error("Wait for the current file action before trying again.");

  const { path, sha } = entry;

  // Block rename and delete when the target file has unsaved edits in the editor.
  if (action !== "create" && dirtyPaths.value.includes(path))
    throw new Error("Save or discard this file's edits before continuing.");

  // Resolve the new relative branch path inside the target folder (for create) or sibling directory (for rename).
  const destination =
    action === "delete"
      ? null
      : branchFilePath(
          action === "create" ? path : fileDirectory(path).replace(/\/$/, ""),
          name,
        );

  const session = fileSession.value;
  fileOperationPending.value = true;
  props.onOperationChange?.(true);

  try {
    let result;
    if (action === "create")
      result = await createFileInSession(session, destination);
    else if (action === "rename")
      result = await renameFileInSession(session, path, destination, sha);
    else if (action === "delete")
      result = await removeFileFromSession(session, path, sha);
    if (!result) return;

    // Repo and file reads can use the commit now, even if the PR API still
    // reports the old head or the intermediate copy commit during a rename.
    const previous = new Set([
      ...(confirmedHead.value?.previous || []),
      props.session?.headSha,
      session.headSha,
      result.copyCommitSha,
    ]);
    confirmedHead.value = { commitSha: result.commitSha, previous };

    // Remove the old path's cached document and tab after a rename or delete.
    if (action !== "create") {
      forgetMethod(path);
      const result = closeFileTab(tabs.value, activeID.value, path);
      tabs.value = result.tabs;
      activeID.value = result.activeID;
    }

    if (destination) {
      // A previously removed file can still have an open tab for its base version.
      forgetMethod(destination);
      files.value = files.value.filter(
        (file) => file.path !== destination || file.status !== "removed",
      );
      openFileMethod(destination);
      loadMethod(destination);
    }

    void props.onSaved();
    snackbar.value = {
      text:
        action === "create"
          ? "File created"
          : action === "rename"
            ? "File renamed"
            : "File deleted",
      description: destination || path,
      status: "success",
    };
  } catch (cause) {
    // Refresh session metadata on conflict (409), server error (>=500), or partial rename recovery so the tree reflects actual branch state.
    if (cause.refresh || cause.status >= 500 || cause.status === 409)
      await props.onSaved();
    throw cause;
  } finally {
    fileOperationPending.value = false;
    props.onOperationChange?.(false);
  }
};

// Compare revisions and counts by value so metadata refreshes don't reload files.
watch(
  [
    () => props.session?.headSha || props.session?.branch,
    () => props.session?.baseSha || props.session?.baseBranch,
    () => props.session?.changedFiles,
  ],
  loadChangesMethod,
  { immediate: true },
);

onUnmounted(() => {
  // Invalidate any pending changed-files request, remove global window listeners, and release parent operation locks.
  requestID++;
  controller?.abort();
  window.removeEventListener("beforeunload", unloadMethod);
  window.removeEventListener("keydown", saveKeyMethod);
  window.removeEventListener("keydown", historyKeyMethod, true);
  props.onOperationChange?.(false);
  finishDialogMethod(false);
});
</script>

<template>
  <div
    ref="workspace"
    class="file-workspace relative flex min-h-0 min-w-0 flex-1"
    :role="!session ? 'region' : undefined"
    :aria-label="!session ? 'Temporary file preview' : undefined"
    @keydown.esc="closeDrawerMethod"
  >
    <!-- 256 px Files tree and Changes list drawer (overlays below 620 px container width) -->
    <FileDrawer
      v-if="session"
      :session="fileSession"
      :open="drawerOpen"
      :view="drawerView"
      :files="files"
      :loading="loading"
      :error="error"
      :incomplete="incomplete"
      :active-path="activePath"
      :opened-paths="openedPaths"
      :on-open="openFileMethod"
      :on-view="(view) => (drawerView = view)"
      :on-retry="loadChangesMethod"
      :can-mutate="canMutateFiles"
      :on-file-operation="fileOperationMethod"
      @close="closeDrawerMethod"
    />

    <!-- Main file editor column: tab bar, error alert, file toolbar, and active content pane -->
    <div class="flex min-h-0 min-w-0 flex-1 flex-col">
      <!-- Top tab strip and Files/Changes drawer toggle -->
      <FileTabs
        :tabs="session ? tabs : draftTabs"
        :disabled="!session"
        :dirty-paths="dirtyPaths"
        :active-id="activePath"
        :drawer-open="drawerOpen"
        :change-count="session?.changedFiles ?? draftTabs.length"
        :loading="session ? loading && !initialized : !draftTabs.length"
        :on-select="(id) => (activeID = id)"
        :on-close="closeFileMethod"
        :on-toggle-drawer="toggleDrawerMethod"
      />

      <!-- Inline error banner when changed-file loading fails while the drawer is closed -->
      <div
        v-if="error && !drawerOpen"
        role="alert"
        class="px-4 py-2 text-ui text-closed"
      >
        {{ error }}
        <button
          type="button"
          class="underline underline-offset-2"
          @click="loadChangesMethod"
        >
          Retry
        </button>
      </div>

      <!-- Active file toolbar: Edit File pane toggle, diff toggle, undo/redo, and Save -->
      <FileToolbar
        v-if="activePath || !session"
        :temporary="Boolean(showingDraft)"
        :path="activePath || ''"
        :doc="activeDocument"
        :inert="fileOperationPending || undefined"
        :session="fileSession"
        :dirty="dirtyPaths.includes(activePath)"
        :changed="activeChange"
        :read-only="
          Boolean(session && !session.canEdit) ||
          activeChange?.status === 'removed'
        "
        :repository-url="
          session &&
          fileRepositoryUrl(session, activePath, activeDocument, activeChange)
        "
        :on-toggle-pane="togglePaneMethod"
        :on-save="() => saveActiveMethod()"
        :on-diff="
          (show) => {
            if (activeDocument) activeDocument.diff = show;
          }
        "
        :on-history="activeHistoryMethod"
      />

      <!-- Active document editor, source, preview split, or saved PR diff -->
      <FileContent
        v-if="activePath"
        :key="contentKey"
        :path="activePath"
        :doc="activeDocument"
        :read-only="Boolean(showingDraft)"
        :inert="fileOperationPending || undefined"
        :session="fileSession"
        :changed="activeChange"
        :modes="editModes"
        :on-select-mode="
          showingDraft ? null : (mode) => (activeDocument.mode = mode)
        "
        :on-close-pane="showingDraft ? null : closePaneMethod"
        :on-change="
          (text) => {
            if (!fileOperationPending) changeMethod(activePath, text);
          }
        "
        :on-retry="
          () => {
            if (!dirtyPaths.includes(activePath))
              loadMethod(activePath, { force: true, background: true });
            else
              snackbar = {
                text: 'Close this tab and save or discard its draft before reloading.',
                status: 'error',
              };
          }
        "
        :on-history="activeHistoryMethod"
      />

      <!-- Temporary new-session placeholder before the first streamed file chunk arrives -->
      <p v-else-if="!session" class="p-5 text-ui text-muted" role="status">
        Waiting for file content…
      </p>

      <!-- Empty state shown when all file tabs are closed in an existing session -->
      <div
        v-else-if="initialized || !loading"
        class="flex min-w-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center"
      >
        <p class="text-sm font-semibold">Open a file to view it</p>
        <p class="text-ui text-muted">
          {{
            files.length
              ? "Pick a changed file from the Changes list."
              : "Pick a file from the Files list."
          }}
        </p>
      </div>
    </div>

    <!-- Unsaved-changes confirmation modal when closing a dirty file tab (Save / Discard / Cancel) -->
    <FileDialog
      v-if="pending"
      :paths="pending.paths"
      :session-number="session.number"
      :busy="savingDialog"
      :can-save="session.canEdit"
      :on-cancel="() => finishDialogMethod(false)"
      :on-discard="() => finishDialogMethod(true)"
      :on-save="savePendingMethod"
    />

    <!-- JSON schema validation errors modal -->
    <FileDialog
      v-else-if="validation.length"
      :errors="validation"
      :session-number="session.number"
      :on-cancel="() => (validation = [])"
    />
  </div>
</template>

<style scoped>
.file-workspace {
  container-type: inline-size;
}
/* Overlay the 256 px file drawer above the editor when the workspace container is narrower than 620 px. */
@container (max-width: 620px) {
  :deep(.drawer-close) {
    display: inline-flex;
  }
  :deep(.file-drawer) {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 6;
    box-shadow: var(--shadow-floating);
  }
}
</style>
