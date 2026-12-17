<script setup>
import { computed, inject, onMounted, onUnmounted, ref } from "vue";
import { copyText } from "@/helpers/clipboard.js";
import { SESSION_STATUS, sessionTag } from "@/helpers/session-status.js";
import { formatSessionDate } from "@/helpers/session-date.js";
import { canSubmitSession, sessionChecks } from "@/helpers/session-checks.js";
import SessionIcon from "./SessionIcon.vue";
import SessionOptions from "./SessionOptions.vue";
import SessionActionDialog from "./SessionActionDialog.vue";

const props = defineProps({
  session: { type: Object, default: null },
  temporary: Boolean,
  draftTitle: { type: String, default: "" },
  draftRepository: { type: String, default: "" },
  failed: { type: Boolean, default: false },
  hasUnsaved: Boolean,
  onUpdated: { type: Function, default: null },
  showViewSwitch: Boolean,
  mobileView: { type: String, default: "chat" },
  onMobileView: { type: Function, default: null },
});

const sidebar = inject("session-sidebar");
const snackbar = inject("set-snackbar");
const header = ref(null);
const wide = ref(true);
const action = ref("");
const copyState = ref("");
const copying = ref(false);
let copyTimer;
let disposed = false;

/**
 * Copy the session's head branch name to the system clipboard, surfacing a
 * dismissible toast notification and resetting the inline copy icon after 2 seconds.
 *
 * @returns {Promise<void>}
 */
const copyBranchMethod = async () => {
  const branch = props.session?.branch;
  if (!branch || copying.value) return;

  copying.value = true;
  window.clearTimeout(copyTimer);

  try {
    await copyText(branch);
    // Abort state and toast updates if the topbar unmounted while the async clipboard write was pending.
    if (disposed) return;

    copyState.value = "Copied";
    snackbar.value = {
      text: "Branch name copied",
      description: branch,
      status: "success",
    };
  } catch {
    if (disposed) return;

    copyState.value =
      "Could not copy. Select the branch name and copy it manually.";
    snackbar.value = { text: copyState.value, status: "error" };
  } finally {
    copying.value = false;
  }

  copyTimer = window.setTimeout(() => {
    copyState.value = "";
  }, 2000);
};

const status = computed(() =>
  props.session ? SESSION_STATUS[sessionTag(props.session)] : null,
);
const updated = computed(() => formatSessionDate(props.session?.updatedAt));
const checks = computed(() =>
  props.session ? sessionChecks(props.session) : null,
);

// Block Submit for review while local file drafts are unsaved or when PR/check/permission rules are not met.
const submitEnabled = computed(
  () => props.session && !props.hasUnsaved && canSubmitSession(props.session),
);
const submitTip = computed(() =>
  props.hasUnsaved
    ? "Save your file changes before submitting for review"
    : !props.session?.canManage
      ? "This account cannot submit this session"
      : !submitEnabled.value
        ? "Checks must pass before submitting for review"
        : `Move draft session #${props.session.number} into review`,
);

let resizeObserver;

onMounted(() => {
  // Collapse check-badge text and the Submit for review button label below 560 px header width.
  resizeObserver = new ResizeObserver(([entry]) => {
    wide.value = entry.contentRect.width >= 560;
  });
  resizeObserver.observe(header.value);
});

onUnmounted(() => {
  disposed = true;
  resizeObserver?.disconnect();
  window.clearTimeout(copyTimer);
});
</script>

<template>
  <!-- Sticky session header with two-line PR identity, status/check chips, mobile view switcher, and actions -->
  <header
    ref="header"
    aria-label="Session navigation"
    class="@container sticky top-0 z-20 flex min-h-[61px] shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-soft bg-bg py-2.5 pr-4 pl-5"
  >
    <!-- Mobile global navigation drawer trigger button (hidden at 860 px and above) -->
    <button
      type="button"
      aria-label="Open sidebar"
      aria-controls="global-navigation"
      :aria-expanded="sidebar.open.value"
      class="-ml-2.5 flex size-11 shrink-0 items-center justify-center rounded-[10px] hover:bg-hover workspace:hidden"
      @click="sidebar.openMethod"
    >
      <SessionIcon name="menu" class="size-5" />
    </button>

    <template v-if="session || temporary">
      <!-- Two-line session identity column -->
      <div
        class="flex min-w-0 flex-1 flex-col gap-0.5 @max-[560px]:basis-[calc(100%-3.5rem)]"
      >
        <!-- First line: session title, PR number link, status badge, and CI/review check chip -->
        <div class="flex min-w-0 items-center gap-2">
          <h1
            class="flex min-w-0 items-center gap-1.5 text-sm leading-[22px] font-semibold"
          >
            <span
              v-if="session || draftTitle"
              :title="session?.title || draftTitle"
              class="truncate"
            >
              {{ session?.title || draftTitle }}
            </span>
            <span
              v-else
              role="status"
              class="file-placeholder h-4 w-44 max-w-[42%] rounded"
            >
              <span class="sr-only">Waiting for session title</span>
            </span>
            <span aria-hidden="true" class="text-muted">·</span>
            <a
              v-if="session"
              :href="session.url"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="`Session #${session.number}`"
              class="shrink-0 text-muted hover:text-primary hover:underline"
              >#{{ session.number }}</a
            >
            <span v-else class="file-placeholder h-3 w-9 shrink-0 rounded"
              ><span class="sr-only">Session number pending</span></span
            >
          </h1>

          <!-- Shimmer placeholders for status and check chips while a temporary session is unpublished -->
          <template v-if="temporary">
            <span class="sr-only">Session status and checks pending</span>
            <span
              aria-hidden="true"
              class="file-placeholder h-[22px] w-14 shrink-0 rounded-full"
            />
            <span
              aria-hidden="true"
              class="file-placeholder h-[22px] shrink-0 rounded-full"
              :class="wide ? 'w-24' : 'w-6'"
            />
          </template>

          <!-- Live PR status chip -->
          <span
            v-else
            :class="status.color"
            class="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[11px] bg-current/7 pr-[9px] pl-[7px] text-meta leading-none font-medium whitespace-nowrap ring-1 ring-border-soft/55 ring-inset"
            ><SessionIcon :name="status.icon" class="size-[13px]" />{{
              status.label
            }}</span
          >

          <!-- Normalized CI and review check status link -->
          <a
            v-if="checks"
            :href="
              session.provider === 'github'
                ? `${session.url}/checks`
                : session.url
            "
            target="_blank"
            rel="noopener noreferrer"
            :title="checks.label"
            :aria-label="checks.label"
            :class="checks.color"
            class="inline-flex h-[22px] shrink-0 items-center gap-1 rounded-[11px] bg-current/7 pr-[9px] pl-[7px] text-meta leading-none font-medium whitespace-nowrap ring-1 ring-border-soft/55 ring-inset hover:brightness-90"
            ><SessionIcon :name="checks.icon" class="size-[13px]" /><span
              :class="!wide ? 'sr-only' : ''"
              >{{ checks.label }}</span
            ></a
          >
        </div>

        <!-- Second line: repository slug, creator handle, branch name, and copy branch button -->
        <div
          class="flex items-center gap-1.5 overflow-hidden text-xs leading-[17px] whitespace-nowrap text-muted"
        >
          <SessionIcon name="repo" class="size-[13px]" />
          <span
            v-if="session || draftRepository"
            :title="
              session ? `${session.owner}/${session.repo}` : draftRepository
            "
            class="min-w-[40px] flex-[0_1_auto] truncate"
            >{{
              session ? `${session.owner}/${session.repo}` : draftRepository
            }}</span
          >
          <span
            v-else
            aria-hidden="true"
            class="file-placeholder h-3 w-20 rounded"
          />
          <template v-if="session?.creatorUsername">
            <span aria-hidden="true" class="shrink-0">·</span>
            <span
              :title="`@${session.creatorUsername}`"
              class="max-w-[45%] shrink-0 truncate"
              >@{{ session.creatorUsername }}</span
            >
          </template>
          <span aria-hidden="true" class="shrink-0">·</span>
          <span
            v-if="session"
            :title="session.branch"
            class="min-w-[40px] flex-[0_1_auto] truncate font-mono text-meta"
            >{{ session.branch }}</span
          >
          <span v-else class="file-placeholder h-3 w-32 rounded"
            ><span class="sr-only">Branch pending</span></span
          >
          <button
            type="button"
            :aria-label="copyState || 'Copy branch name'"
            :title="copyState || 'Copy branch name'"
            :disabled="!session?.branch || copying"
            :class="
              copyState === 'Copied'
                ? 'text-open'
                : copyState
                  ? 'text-closed'
                  : 'text-muted'
            "
            class="flex size-5 shrink-0 items-center justify-center rounded hover:bg-hover disabled:opacity-40"
            @click="copyBranchMethod"
          >
            <SessionIcon
              :name="
                copyState === 'Copied'
                  ? 'check-circle'
                  : copyState
                    ? 'alert'
                    : 'copy'
              "
              class="size-[13px]"
            />
          </button>
        </div>
      </div>

      <!-- Formatted last-updated timestamp -->
      <time
        v-if="updated"
        :datetime="session.updatedAt"
        class="order-last basis-full text-meta text-muted @min-[900px]:order-none @min-[900px]:basis-auto"
        >Last updated {{ updated }}</time
      >

      <!-- Mobile Chat / Files panel toggle group (below 860 px viewport width) -->
      <div
        v-if="showViewSwitch && onMobileView"
        role="group"
        aria-label="Workspace view"
        class="flex shrink-0 gap-0.5 rounded-[10px] bg-hover p-[3px]"
      >
        <button
          :aria-pressed="mobileView === 'chat'"
          type="button"
          :class="
            mobileView === 'chat'
              ? 'bg-elev text-text shadow-sm'
              : 'text-muted hover:text-text'
          "
          class="h-[34px] rounded-lg px-3 text-[12.5px] font-medium"
          @click="onMobileView('chat')"
        >
          Chat
        </button>
        <button
          :aria-pressed="mobileView === 'files'"
          type="button"
          :class="
            mobileView === 'files'
              ? 'bg-elev text-text shadow-sm'
              : 'text-muted hover:text-text'
          "
          class="h-[34px] rounded-lg px-3 text-[12.5px] font-medium"
          @click="onMobileView('files')"
        >
          Files
        </button>
      </div>

      <!-- Primary Submit for review button for draft sessions with changed files -->
      <button
        v-if="
          temporary || (session.status === 'draft' && session.changedFiles > 0)
        "
        type="button"
        aria-label="Submit for review"
        :title="temporary ? 'Available after publication' : submitTip"
        :disabled="!submitEnabled"
        class="flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-[9px] text-[12.5px] font-semibold whitespace-nowrap text-on-primary disabled:cursor-default disabled:bg-hover disabled:text-muted workspace:h-8"
        :class="wide ? 'px-3.5' : ''"
        @click="action = 'review'"
      >
        <SessionIcon name="pr-open" class="size-[15px]" /><span v-if="wide"
          >Submit for review</span
        >
      </button>

      <!-- Session options dropdown menu and action confirmation modal -->
      <SessionOptions
        :disabled="temporary"
        :session="session"
        :on-action="(value) => (action = value)"
      />
      <SessionActionDialog
        v-if="action"
        :session="session"
        :action="action"
        :on-close="() => (action = '')"
        :on-updated="onUpdated"
      />
    </template>

    <!-- Fallback when the session PR failed to load -->
    <p v-else-if="failed" class="flex-1 text-ui text-muted">
      Session unavailable
    </p>

    <!-- Initial loading skeleton while PR metadata is being fetched -->
    <div
      v-else
      role="status"
      class="flex min-w-0 flex-1 flex-col gap-2 py-1 motion-safe:animate-pulse"
    >
      <span class="sr-only">Loading session…</span
      ><span
        aria-hidden="true"
        class="h-3.5 w-2/5 rounded bg-border-soft"
      ></span
      ><span
        aria-hidden="true"
        class="h-2.5 w-3/5 rounded bg-border-soft"
      ></span>
    </div>
  </header>
</template>
