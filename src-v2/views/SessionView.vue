<script setup>
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import useFileWorkspaces from "@/stores/file-workspaces.js";
import useSessionsStore from "@/stores/sessions.js";
import sessionError from "@/helpers/session-error.js";
import useChatLayout from "@/helpers/use-chat-layout.js";
import useChatStore from "@/stores/chat.js";
import { SessionTopbar } from "@/components/session";
import { FileWorkspace } from "@/components/file-browser";
import { ChatPanel, ChatResizeHandles } from "@/components/chat";
import { getChatConfig } from "@/helpers/chat-config.js";
import NewSessionView from "./NewSessionView.vue";
import useGitStore from "@/stores/git.js";
import { chatPrTitle } from "@/helpers/chat-output.js";
import { brokerGitUsername } from "@/api/git-broker.js";
const chatConfig = getChatConfig();

const route = useRoute();
const router = useRouter();
const gitStore = useGitStore();
const newSession = computed(() => !route.params.sessionNumber);
const connecting = ref(false);
const collapsed = ref(false);
const workspaceKey = ref(0);
const sessionsStore = useSessionsStore();
const session = ref(null);
const error = ref("");
const workspaces = useFileWorkspaces();
const hasUnsaved = computed(() =>
  workspaces.hasEdits(route.params.sessionNumber),
);
const fileOperationPending = ref(false);

const fileWorkspaceRef = ref(null);
const workspaceContainer = ref(null);

const mobileView = ref("chat");
const {
  mode,
  style,
  bounds,
  narrow,
  dockedWidth,
  containerWidth,
  dragging,
  resetMethod,
  startDragMethod,
  startResizeMethod,
  startDockedResizeMethod,
  dockedKeyMethod,
  toggleDockMethod,
} = useChatLayout(workspaceContainer, mobileView);
const temporaryMobile = computed(() => newSession.value && narrow.value);
const floatingOnMobile = computed(
  () => temporaryMobile.value && mobileView.value === "files",
);
const expandButton = ref(null);

/**
 * Collapse the session chat panel into a floating pill button (and switch narrow
 * mobile viewports to the Files view), moving focus to the expand pill.
 *
 * @returns {Promise<void>}
 */
const minimizeChatMethod = async () => {
  collapsed.value = true;
  if (narrow.value) mobileView.value = "files";
  await nextTick();
  expandButton.value?.focus();
};

/**
 * Expand a minimized chat pill back into the full chat panel and focus its
 * minimize control.
 *
 * @returns {Promise<void>}
 */
const expandChatMethod = async () => {
  collapsed.value = false;
  if (narrow.value && !newSession.value) mobileView.value = "chat";
  await nextTick();
  workspaceContainer.value
    ?.querySelector('[aria-label="Minimize chat"]')
    ?.focus();
};

// Keep narrow viewports on the Files view if the chat panel was already minimized before resizing.
watch(narrow, (isNarrow) => {
  if (isNarrow && collapsed.value) mobileView.value = "files";
});

const chatStore = useChatStore();
const conversation = shallowRef(chatStore.createConversation());
const chat = computed(() => conversation.value.state);

// Render the centered NewSessionView starter until the first prompt turn begins.
const starter = computed(
  () => newSession.value && !chat.value.busy && !chat.value.messages.length,
);

// Format the parallel-generated draft title using the preset PR title template once identity arrives.
const draftTitle = computed(() => {
  const identity = chat.value.draftIdentity;
  const username = brokerGitUsername(gitStore.context);
  return identity?.title && username
    ? chatPrTitle(chatConfig.publishing.prTitle, identity, username)
    : identity?.title;
});
const messages = computed(() => chat.value.messages);
const readOnlyRepo = computed(
  () => gitStore.context?.repository?.permissions?.push === false,
);

// Local edits are valid chat context. Wait for any in-flight Git writes first.
const blockedReason = computed(() =>
  newSession.value && readOnlyRepo.value
    ? "This repository is read-only for your current Git broker credentials. You cannot start a new session or save changes."
    : fileOperationPending.value
      ? "Wait for the file operation to finish before asking for another change."
      : fileWorkspaceRef.value?.saving
        ? "Wait for the file to finish saving before asking for another change."
        : "",
);

/**
 * Submit a prompt payload to the active conversation, registering a temporary
 * `?draft=` query ID on the first new-session send and revealing the mobile file preview.
 *
 * @param {{ text: string, model?: string, attachments?: File[] }} payload - Outgoing composer message, model, and attachments.
 * @returns {boolean} True when the turn was accepted and started, false when blocked or invalid.
 */
const sendMethod = (payload) => {
  if (blockedReason.value || (!newSession.value && !session.value?.canEdit))
    return false;

  const editor = session.value
    ? fileWorkspaceRef.value?.chatEditor()
    : undefined;
  if (session.value && !editor) return false;
  const accepted = conversation.value.sendMethod(
    payload,
    session.value,
    editor,
  );

  // Register a local draft UUID in the URL so the in-progress temporary session survives in-app navigation.
  if (accepted && newSession.value && !route.query.draft) {
    const draft = chatStore.registerDraft(conversation.value, payload.text);
    void router.replace({
      name: "new-session",
      query: { ...route.query, draft },
    });
  }

  // On narrow viewports, collapse the new-session chat into a pill so the streaming file preview is visible.
  if (accepted && newSession.value && narrow.value) {
    collapsed.value = true;
    mobileView.value = "files";
  }

  return accepted;
};

/**
 * Retry publishing a pending AI draft when the workspace is editable and has no unsaved manual file edits.
 *
 * @returns {void}
 */
const retryChatMethod = () => {
  if (
    !blockedReason.value &&
    !hasUnsaved.value &&
    (newSession.value || session.value?.canEdit)
  )
    conversation.value.retryMethod();
};

/**
 * Transition the temporary new-session route to the newly published PR session
 * route (`/:sessionNumber`), keeping the preview visible if navigation is blocked.
 *
 * @returns {Promise<void>}
 */
const openPublishedMethod = async () => {
  const source = chat.value;
  const number = source.publication?.session.number;
  if (!number) return;

  try {
    if (
      !(await router.replace({
        name: "session",
        params: { sessionNumber: number },
      }))
    )
      return;
  } catch {
    // Keep the preview visible if navigation fails after a successful save.
  }

  source.error = "The files were saved. Open the session to continue.";
};

// Automatically route from the temporary new-session preview to `/:sessionNumber` once initial publication finishes.
watch(
  () => [chat.value.completed, chat.value.busy],
  () => {
    if (newSession.value && chat.value.completed && !chat.value.busy)
      void openPublishedMethod();
  },
);

// Apply verified PR details directly from a completed chat publication without issuing a redundant foreground fetch.
watch(
  () => chat.value.completed,
  () => {
    const published = chat.value.publication?.session;
    if (published?.number !== Number(route.params.sessionNumber)) return;
    // Publication already verified these details; discard older in-flight reads.
    requestID++;
    controller?.abort();
    loading = false;
    error.value = "";
    session.value = { ...published };
  },
);

// Cancel any in-flight AI generation if the session transitions to read-only (closed or merged).
watch(
  () => session.value?.canEdit,
  (editable) => {
    if (editable === false) conversation.value.cancelMethod();
  },
);

/**
 * Warn the user via the native browser `beforeunload` dialog if any chat turn
 * or temporary draft is still unfinished when closing or reloading the tab.
 *
 * @param {BeforeUnloadEvent} event - Browser beforeunload event.
 * @returns {void}
 */
const chatUnloadMethod = (event) => {
  if (chatStore.hasUnfinishedWork()) {
    event.preventDefault();
    event.returnValue = "";
  }
};

let requestID = 0;
let controller;
let refreshTimer;
let loading = false;

/**
 * Fetch full PR session details for the current route parameter, aborting any
 * older request and preserving the mounted workspace during background refreshes.
 *
 * @param {boolean} [refresh=false] - True to keep the current `session` ref mounted while refreshing metadata.
 * @returns {Promise<void>}
 */
const querySessionDetailsMethod = async (refresh = false) => {
  const currentRequest = ++requestID;
  controller?.abort();
  controller = new AbortController();
  if (!refresh) session.value = null;
  error.value = "";
  loading = true;

  try {
    const data = await sessionsStore.getSession(
      Number(route.params.sessionNumber),
      controller.signal,
    );
    if (currentRequest === requestID) {
      session.value = data;
    }
  } catch (cause) {
    if (currentRequest === requestID) error.value = sessionError(cause);
  } finally {
    if (currentRequest === requestID) loading = false;
  }
};

/**
 * Refresh the current session's PR details in place after file saves or topbar actions.
 *
 * @returns {Promise<void>}
 */
const refreshSessionMethod = () => querySessionDetailsMethod(true);

/**
 * Poll active (`"draft"` or `"open"`) session metadata every 30 seconds and on
 * window focus while the document tab is visible and no foreground load is running.
 *
 * @returns {void}
 */
const backgroundRefreshMethod = () => {
  if (
    !loading &&
    document.visibilityState === "visible" &&
    session.value &&
    ["draft", "open"].includes(session.value.status)
  )
    refreshSessionMethod();
};

/**
 * Reveal the file workspace (switching mobile viewports to `"files"`) and open
 * the requested file tab when a path is clicked in a chat card.
 *
 * @param {string} path - Workspace-relative file path to open in `FileWorkspace`.
 * @returns {void}
 */
const handleOpenFileMethod = (path) => {
  if (narrow.value) mobileView.value = "files";
  nextTick(() => {
    fileWorkspaceRef.value?.openFile(path);
  });
};

/**
 * Reveal the file workspace and open its Changes drawer tab when triggered
 * from the session welcome card in chat.
 *
 * @returns {void}
 */
const handleOpenChangesMethod = () => {
  if (narrow.value) mobileView.value = "files";
  nextTick(() => {
    fileWorkspaceRef.value?.openChanges();
  });
};

// Reconcile the active conversation, workspace key, and PR details across route, scope, and temporary draft transitions.
watch(
  [
    () => route.params.sessionNumber,
    () => chatStore.scopeMethod(),
    () => chatStore.newSessionRevision,
    () => route.query.draft,
  ],
  async ([number, , , draftId], [previousNumber, previousScope] = []) => {
    const previous = conversation.value;
    const draft = !number && draftId ? chatStore.findDraft(draftId) : null;

    if (!number && draftId && !draft) {
      // Temporary chats belong to this tab. A stale link opens a fresh composer.
      void router.replace({ name: "new-session" });
      return;
    }

    const savedNumber = draft?.conversation.state.publication?.session.number;
    if (savedNumber) {
      // History may still contain the local draft URL after a background save.
      void router.replace({
        name: "session",
        params: { sessionNumber: savedNumber },
      });
      return;
    }

    conversation.value = number
      ? chatStore.getConversation(Number(number))
      : draft?.conversation || chatStore.createConversation();
    const published = conversation.value.state.publication?.session;

    if (draft && previous === conversation.value) return;

    if (
      previousScope &&
      !previousNumber &&
      previous === conversation.value &&
      published?.number === Number(number)
    ) {
      // The broker already verified this PR, branch and commit. Promote the live workspace.
      session.value = published;
      await nextTick();
      previous.state.previewFiles = [];
      return;
    }

    const request = ++requestID;
    controller?.abort();
    loading = false;
    connecting.value = false;
    workspaceKey.value++;

    if (published?.number === Number(number)) {
      conversation.value.state.previewFiles = [];
    }

    resetMethod();
    collapsed.value = Boolean(
      number && router.options.history.state.manualSession,
    );
    if (collapsed.value) mobileView.value = "files";
    fileOperationPending.value = false;
    session.value = null;
    error.value = "";

    if (number) {
      await querySessionDetailsMethod();
      return;
    }

    connecting.value = true;
    try {
      await sessionsStore.ensureConnected();
    } catch (cause) {
      if (request === requestID) chat.value.error = sessionError(cause);
    } finally {
      if (request === requestID) connecting.value = false;
    }
  },
  { immediate: true },
);

// Synchronize the active session ref when sidebar actions update full PR details in the sessions store.
watch(
  () =>
    sessionsStore.sessions.find(
      (item) => item.number === Number(route.params.sessionNumber),
    ),
  (updated) => {
    // Sidebar actions load details too, but list summaries lack commit information.
    if (updated?.hasDetails && session.value?.number === updated.number)
      session.value = updated;
  },
);

onMounted(() => {
  if (collapsed.value) mobileView.value = "files";
  window.addEventListener("beforeunload", chatUnloadMethod);
  window.addEventListener("focus", backgroundRefreshMethod);
  refreshTimer = window.setInterval(backgroundRefreshMethod, 30000);
});

onUnmounted(() => {
  window.removeEventListener("beforeunload", chatUnloadMethod);
  requestID++;
  controller?.abort();
  window.clearInterval(refreshTimer);
  window.removeEventListener("focus", backgroundRefreshMethod);
});
</script>

<template>
  <section class="relative flex h-full min-h-0 flex-col overflow-hidden">
    <!-- Centered new-session AI prompt and manual creation starter before the first turn starts -->
    <NewSessionView
      v-if="starter"
      :key="workspaceKey"
      :connecting="connecting"
      :error="chat.error"
      :on-send="sendMethod"
    />

    <!-- Two-line PR session header with status/check chips, mobile Chat/Files switcher, and session actions -->
    <SessionTopbar
      v-else
      :key="`topbar-${workspaceKey}`"
      :temporary="newSession"
      :draft-title="draftTitle"
      :draft-repository="gitStore.context?.repository?.repo"
      :session="session"
      :failed="Boolean(error) && !session"
      :on-updated="refreshSessionMethod"
      :has-unsaved="hasUnsaved || fileOperationPending"
      :mobile-view="mobileView"
      :show-view-switch="narrow && chatConfig.enabled"
      :on-mobile-view="
        (view) => {
          mobileView = view;
          collapsed = newSession && view === 'files';
        }
      "
    />

    <!-- Session details load error banner with Retry action -->
    <div v-if="error" class="shrink-0 px-6 py-3">
      <p role="alert">{{ error }}</p>
      <button
        type="button"
        class="mt-2 rounded-lg px-3 py-2 text-primary hover:bg-hover"
        @click="refreshSessionMethod"
      >
        Retry
      </button>
    </div>

    <!-- Keep both panels mounted across layout changes to retain drafts and tabs. -->
    <div
      v-if="!starter && (session || newSession)"
      :key="workspaceKey"
      ref="workspaceContainer"
      class="relative flex min-h-0 flex-1 overflow-hidden"
    >
      <!-- Docked, floating, or minimized session chat container -->
      <aside
        v-show="
          chatConfig.enabled &&
          (collapsed || newSession || !narrow || mobileView === 'chat')
        "
        aria-label="Session chat"
        :style="collapsed ? undefined : style"
        :class="
          collapsed
            ? 'absolute right-4 bottom-4 z-[45] rounded-2xl border border-border-soft shadow-floating'
            : floatingOnMobile
              ? 'absolute inset-x-2 bottom-2 z-[45] h-3/5 rounded-2xl border border-border-soft shadow-floating'
              : mode === 'floating'
                ? 'absolute z-[45] rounded-2xl border border-border-soft shadow-floating'
                : mode === 'docked'
                  ? 'relative h-full shrink-0 border-r border-border-soft'
                  : 'h-full w-full'
        "
        class="flex min-h-0 min-w-0 flex-col bg-elev"
      >
        <!-- Minimized floating pill button to re-expand the chat panel -->
        <button
          v-if="collapsed"
          ref="expandButton"
          type="button"
          aria-label="Expand chat"
          class="rounded-2xl bg-primary px-4 py-2 text-ui font-semibold text-on-primary"
          @click="expandChatMethod"
        >
          {{ chatConfig.preset.ui.panelTitle }}
        </button>

        <!-- Eight-direction resize handles when the chat panel is floating on desktop -->
        <ChatResizeHandles
          v-if="mode === 'floating' && !collapsed"
          :on-resize="startResizeMethod"
        />

        <!-- Main interactive chat message timeline, progress indicator, and composer -->
        <ChatPanel
          :mode="
            temporaryMobile ? (floatingOnMobile ? 'floating' : 'docked') : mode
          "
          :expand-on-dock="temporaryMobile"
          v-show="!collapsed"
          :session="session"
          :messages="messages"
          :busy="chat.busy"
          :review-in-editor="chat.reviewInEditor"
          :phase="chat.phase"
          :progress="chat.progress"
          :blocked-reason="blockedReason"
          :error="chat.error"
          :can-retry="Boolean(chat.pending) && !blockedReason && !hasUnsaved"
          :can-stop="chat.busy && chat.phase !== 'saving'"
          :on-retry="retryChatMethod"
          :on-stop="conversation.cancelMethod"
          :active="
            !collapsed && (newSession || !narrow || mobileView === 'chat')
          "
          :compact="
            mode === 'floating'
              ? bounds.w < 470
              : mode === 'docked'
                ? dockedWidth < 470
                : containerWidth < 470
          "
          :on-minimize="minimizeChatMethod"
          :on-dock="() => toggleDockMethod(true)"
          :on-float="() => toggleDockMethod(false)"
          :on-drag-start="narrow ? null : startDragMethod"
          :on-open-file="handleOpenFileMethod"
          :on-open-changes="handleOpenChangesMethod"
          :on-send="sendMethod"
        >
          <template #after-progress>
            <p
              v-if="
                fileWorkspaceRef?.chatNotice &&
                !blockedReason &&
                session?.canEdit &&
                !chat.busy
              "
              role="status"
              class="break-words text-ui text-muted"
            >
              {{ fileWorkspaceRef.chatNotice }}
            </p>
            <!-- Fallback navigation link if automatic routing after initial publication is interrupted -->
            <button
              v-if="newSession && chat.completed && !chat.busy"
              type="button"
              class="rounded px-3 py-2 text-primary hover:bg-hover"
              @click="openPublishedMethod"
            >
              View session #{{ chat.session.number }}
            </button>
          </template>
        </ChatPanel>
      </aside>

      <!-- Vertical resize splitter between docked chat and the file workspace -->
      <div
        v-if="chatConfig.enabled && mode === 'docked' && !collapsed"
        role="separator"
        aria-orientation="vertical"
        aria-label="Chat width"
        :aria-valuemin="320"
        :aria-valuemax="Math.max(320, containerWidth - 380)"
        :aria-valuenow="dockedWidth"
        :aria-valuetext="`${dockedWidth} pixels`"
        tabindex="0"
        title="Drag or use arrow keys to resize. Press Enter to reset."
        :class="dragging ? 'bg-tint' : 'bg-transparent'"
        class="relative z-10 -mx-[3px] flex w-[7px] shrink-0 cursor-col-resize touch-none justify-center hover:bg-tint focus-visible:bg-tint"
        @pointerdown="startDockedResizeMethod"
        @keydown="dockedKeyMethod"
      >
        <span class="h-full w-px bg-border-soft" />
      </div>

      <!-- Persistent file browser, editor, preview split, and diff workspace -->
      <div
        v-show="!chatConfig.enabled || !narrow || mobileView === 'files'"
        :inert="(!newSession && chat.busy) || undefined"
        class="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-bg"
      >
        <FileWorkspace
          ref="fileWorkspaceRef"
          :draft-files="chat.previewFiles"
          :session="session"
          :active="
            (!chatConfig.enabled || !narrow || mobileView === 'files') &&
            !newSession &&
            !chat.busy
          "
          :publication="chat.publication"
          :on-reveal="() => (mobileView = 'files')"
          :on-saved="refreshSessionMethod"
          :on-operation-change="(value) => (fileOperationPending = value)"
        />
      </div>
    </div>
  </section>
</template>
