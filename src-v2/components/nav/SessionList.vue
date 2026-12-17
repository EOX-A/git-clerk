<script setup>
import { computed, ref } from "vue";
import { storeToRefs } from "pinia";
import { useRoute } from "vue-router";
import useChatStore from "@/stores/chat.js";
import useSessionsStore from "@/stores/sessions.js";
import { SESSION_STATUS, sessionTag } from "@/helpers/session-status.js";
import NavIcon from "@/components/nav/NavIcon.vue";
import SessionActivity from "./SessionActivity.vue";
import SessionListPlaceholder from "@/components/nav/SessionListPlaceholder.vue";
import { SessionActionDialog, SessionOptions } from "@/components/session";
import useScrollbar from "@/helpers/use-scrollbar.js";

defineProps({
  onSelectDraft: { type: Function, required: true },
  onSelectSession: { type: Function, required: true },
});

const route = useRoute();
const { isScrolling, scrollMethod } = useScrollbar();
const chatStore = useChatStore();
const sessionsStore = useSessionsStore();
const {
  sessions,
  visibleSessions,
  sessionGroups,
  group,
  collapsedGroups,
  filtersActive,
  allLoaded,
  loading,
  error,
} = storeToRefs(sessionsStore);
// Keep active work reachable even when a filter or collapsed group hides its row.
const hiddenActiveSessions = computed(() => {
  const displayed = new Set(
    sessionGroups.value
      .filter(
        (item) => group.value === "none" || !collapsedGroups.value.has(item.id),
      )
      .flatMap((item) => item.sessions.map(({ number }) => number)),
  );
  return sessions.value.filter(({ number }) => {
    if (displayed.has(number)) return false;
    const { running, unsaved } = chatStore.sessionActivity(number);
    return running || unsaved;
  });
});
const actionSession = ref(null);
const action = ref("");

const openActionMethod = (session, value) => {
  actionSession.value = session;
  action.value = value;
};
const closeActionMethod = () => {
  actionSession.value = null;
  action.value = "";
};
const updatedSessionMethod = async () => {
  if (!actionSession.value) return;
  try {
    actionSession.value = await sessionsStore.getSession(
      actionSession.value.number,
    );
  } catch {
    /* Ignore refresh errors; the store keeps existing row data. */
  }
};
</script>

<template>
  <div
    role="region"
    aria-label="Session list"
    tabindex="0"
    class="nav-scrollbar min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 pb-2"
    :aria-busy="loading"
    :data-scrolling="isScrolling"
    @scroll.passive="scrollMethod"
  >
    <button
      v-for="draft in chatStore.temporarySessions"
      :key="draft.id"
      :data-running="draft.conversation.state.busy"
      type="button"
      :aria-current="route.query.draft === draft.id ? 'page' : undefined"
      :class="
        route.query.draft === draft.id
          ? 'bg-elev shadow-selected'
          : 'hover:bg-hover'
      "
      class="flex min-h-11 w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left"
      @click="onSelectDraft(draft.id)"
    >
      <NavIcon name="pr-draft" class="mt-0.5 size-4 text-muted" />
      <span class="min-w-0 flex-1">
        <span
          class="block truncate text-ui font-medium"
          :title="draft.prompt"
          >{{
            draft.conversation.state.draftIdentity?.title || draft.prompt
          }}</span
        >
        <span class="block text-meta text-muted">Preparing new session</span>
        <SessionActivity
          :running="draft.conversation.state.busy"
          :unsaved="chatStore.hasUnsavedFiles(draft.conversation.state)"
        />
      </span>
    </button>
    <button
      v-for="session in hiddenActiveSessions"
      :key="session.number"
      :data-running="chatStore.sessionActivity(session.number).running"
      type="button"
      class="block min-h-11 w-full rounded-lg px-2.5 py-2 text-left hover:bg-hover"
      :aria-current="
        Number(route.params.sessionNumber) === session.number
          ? 'page'
          : undefined
      "
      @click="onSelectSession(session)"
    >
      <span class="block truncate text-ui"
        >#{{ session.number }} · {{ session.title }}</span
      >
      <SessionActivity v-bind="chatStore.sessionActivity(session.number)" />
    </button>
    <p
      v-if="
        !chatStore.temporarySessions.length &&
        !hiddenActiveSessions.length &&
        allLoaded &&
        !loading &&
        !error &&
        !visibleSessions.length
      "
      class="px-2.5 py-3.5 text-ui text-muted"
    >
      {{
        filtersActive ? "No sessions match these filters." : "No sessions yet."
      }}
    </p>
    <div v-for="(sessionGroup, index) in sessionGroups" :key="sessionGroup.id">
      <button
        v-if="group !== 'none'"
        type="button"
        :aria-expanded="!collapsedGroups.has(sessionGroup.id)"
        :aria-controls="`session-group-${index}`"
        :title="sessionGroup.title"
        class="mt-1.5 flex min-h-7 w-full items-center gap-1.5 rounded-md pr-2.5 pl-1.5 text-meta font-semibold text-muted hover:bg-hover hover:text-text"
        @click="sessionsStore.toggleGroup(sessionGroup.id)"
      >
        <NavIcon
          :name="
            collapsedGroups.has(sessionGroup.id) ? 'chev-right' : 'chev-down'
          "
          class="size-[13px]"
        />
        <NavIcon :name="group === 'org' ? 'org' : 'repo'" class="size-[13px]" />
        <span class="min-w-0 flex-1 truncate text-left">{{
          sessionGroup.label
        }}</span>
        <span class="font-medium">{{ sessionGroup.sessions.length }}</span>
      </button>
      <ul
        :id="`session-group-${index}`"
        v-show="group === 'none' || !collapsedGroups.has(sessionGroup.id)"
        class="space-y-px"
      >
        <li
          v-for="session in sessionGroup.sessions"
          :key="session.id"
          :data-selected="Number(route.params.sessionNumber) === session.number"
          class="group/row relative"
        >
          <button
            type="button"
            :data-running="chatStore.sessionActivity(session.number).running"
            :aria-label="`${session.title}, Session #${session.number}${session.creatorUsername ? `, @${session.creatorUsername}` : ''}, ${SESSION_STATUS[sessionTag(session)].label}${chatStore.sessionActivity(session.number).running ? ', Running' : ''}${chatStore.sessionActivity(session.number).unsaved ? ', Unsaved files' : ''}`"
            :aria-current="
              Number(route.params.sessionNumber) === session.number
                ? 'page'
                : undefined
            "
            :title="`${session.title} · ${SESSION_STATUS[sessionTag(session)].label}`"
            :class="
              Number(route.params.sessionNumber) === session.number
                ? 'bg-elev font-medium shadow-selected'
                : 'hover:bg-hover'
            "
            class="flex min-h-11 w-full items-start gap-2.5 rounded-lg py-2 pr-9 pl-2.5 text-left"
            @click="onSelectSession(session)"
          >
            <NavIcon
              :name="SESSION_STATUS[sessionTag(session)].icon"
              :class="SESSION_STATUS[sessionTag(session)].color"
              class="mt-0.5 size-4"
            />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-ui">{{ session.title }}</span>
              <span class="block truncate text-meta font-normal text-muted">
                #{{ session.number
                }}<template v-if="session.creatorUsername">
                  · @{{ session.creatorUsername }}</template
                ><template v-if="group === 'repo'">
                  · {{ SESSION_STATUS[sessionTag(session)].label }}</template
                >
              </span>
              <SessionActivity
                v-bind="chatStore.sessionActivity(session.number)"
              />
            </span>
          </button>
          <div class="absolute top-2.5 right-1.5">
            <SessionOptions
              :session="session"
              compact
              :label="`More options for ${session.title}`"
              :on-action="(value) => openActionMethod(session, value)"
            />
          </div>
        </li>
      </ul>
    </div>
    <SessionActionDialog
      v-if="action && actionSession"
      :session="actionSession"
      :action="action"
      :on-close="closeActionMethod"
      :on-updated="updatedSessionMethod"
    />
    <div v-if="loading && !allLoaded" role="status">
      <span class="sr-only">{{
        filtersActive
          ? "Loading sessions for these filters…"
          : sessions.length
            ? "Loading more sessions…"
            : "Loading sessions…"
      }}</span>
      <SessionListPlaceholder :rows="sessions.length ? 3 : 6" />
    </div>
    <div v-if="error" class="px-2.5 py-3.5">
      <p role="alert" class="text-ui text-muted">{{ error }}</p>
      <button
        type="button"
        class="mt-2 min-h-9 rounded-lg px-2 text-ui font-medium text-primary hover:bg-hover"
        :disabled="loading"
        @click="sessionsStore.loadSessions()"
      >
        Retry
      </button>
    </div>
  </div>
</template>

<style scoped>
button[data-running="true"] {
  position: relative;
}
button[data-running="true"]::before {
  content: "";
  position: absolute;
  inset-block: 0.5rem;
  inset-inline-start: 0;
  width: 3px;
  border-radius: 2px;
  background: var(--gc-primary);
}
@media (prefers-reduced-motion: no-preference) {
  button[data-running="true"]::before {
    animation: session-activity-pulse 1.6s ease-in-out infinite;
  }
  @keyframes session-activity-pulse {
    50% {
      opacity: 0.25;
    }
  }
}
</style>
