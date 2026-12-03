import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  connectGitBroker,
  createSessionByName,
  getSessionsList,
  getSessionDetails,
} from "@/api/index.js";
import useGitStore from "@/stores/git.js";
import sessionError from "@/helpers/session-error.js";
import { SESSION_STATUS, sessionTag } from "@/helpers/session-status.js";
import {
  DEFAULT_SESSION_SORT,
  filterSessions,
  groupSessions,
  isMySession,
  sessionFilterSummary,
} from "@/helpers/session-filters.js";

const useSessionsStore = defineStore("sessions-v2", () => {
  const gitStore = useGitStore();
  const sessions = ref([]);
  const loading = ref(false);
  const error = ref("");
  const pageInfo = ref(null);
  const onlyMine = ref(true);
  const statuses = ref([]);
  const sort = ref(DEFAULT_SESSION_SORT);
  const group = ref("none");
  const collapsedGroups = ref(new Set());
  const filterSummary = computed(() =>
    sessionFilterSummary(statuses.value, sort.value, group.value),
  );
  const filtersActive = computed(() => Boolean(filterSummary.value));
  const visibleSessions = computed(() =>
    filterSessions(sessions.value, statuses.value, sort.value, {
      onlyMine: onlyMine.value,
      user: gitStore.user,
    }),
  );
  const sessionGroups = computed(() =>
    groupSessions(visibleSessions.value, group.value),
  );
  const statusCounts = computed(() => {
    const scoped = onlyMine.value
      ? sessions.value.filter((session) => isMySession(session, gitStore.user))
      : sessions.value;
    return Object.fromEntries(
      Object.keys(SESSION_STATUS).map((status) => [
        status,
        scoped.filter((session) => sessionTag(session) === status).length,
      ]),
    );
  });
  const allLoaded = computed(() => pageInfo.value?.hasNextPage === false);
  let connecting = null;
  let requestID = 0;
  let listController = null;

  async function ensureConnected() {
    if (useGitStore().context) return;
    // The sidebar and a directly opened session can initialize at the same time.
    if (!connecting)
      connecting = connectGitBroker().finally(() => {
        connecting = null;
      });
    await connecting;
  }

  async function loadSessions(reset = false) {
    if (reset) {
      listController?.abort();
      sessions.value = [];
      pageInfo.value = null;
    } else if (loading.value || allLoaded.value) {
      return;
    }
    const currentRequest = ++requestID;
    const controller = new AbortController();
    listController = controller;
    loading.value = true;
    error.value = "";
    try {
      await ensureConnected();
      if (currentRequest !== requestID) return;
      do {
        const result = await getSessionsList(
          pageInfo.value?.endCursor ?? null,
          controller.signal,
        );
        if (currentRequest !== requestID) return;
        sessions.value = [
          ...new Map(
            [...sessions.value, ...result.data].map((session) => [
              session.id,
              session,
            ]),
          ).values(),
        ];
        pageInfo.value = result.pageInfo;
      } while (pageInfo.value.hasNextPage);
    } catch (cause) {
      if (currentRequest === requestID) error.value = sessionError(cause);
    } finally {
      if (currentRequest === requestID) {
        loading.value = false;
        listController = null;
      }
    }
  }

  function setOnlyMine(value) {
    const next = Boolean(value);
    if (onlyMine.value === next) return;
    onlyMine.value = next;
  }

  function toggleOnlyMine() {
    return setOnlyMine(!onlyMine.value);
  }

  function toggleStatus(status) {
    statuses.value = statuses.value.includes(status)
      ? statuses.value.filter((value) => value !== status)
      : [...statuses.value, status];
  }

  function setSort(value) {
    if (sort.value === value) return;
    sort.value = value;
  }

  function setGroup(value) {
    group.value = value;
  }

  function clearFilters() {
    statuses.value = [];
    sort.value = DEFAULT_SESSION_SORT;
    group.value = "none";
    collapsedGroups.value = new Set();
  }

  function toggleGroup(id) {
    const closed = new Set(collapsedGroups.value);
    if (closed.has(id)) closed.delete(id);
    else closed.add(id);
    collapsedGroups.value = closed;
  }

  async function createSession(name, attempt, onProgress, initialFiles) {
    await ensureConnected();
    const session = await createSessionByName(
      name,
      attempt,
      onProgress,
      initialFiles,
    );
    return rememberSession(session);
  }

  function rememberSession(session) {
    // Cancel older pages so they cannot erase the new session or stale the counts.
    requestID++;
    listController?.abort();
    listController = null;
    loading.value = false;
    error.value = "";
    sessions.value = [
      session,
      ...sessions.value.filter((item) => item.number !== session.number),
    ];
    if (!allLoaded.value) void loadSessions();
    return session;
  }

  async function getSession(number, signal) {
    await ensureConnected();
    signal?.throwIfAborted();
    // Sidebar rows are summaries; the header always needs fresh PR details.
    const session = await getSessionDetails(number, signal);
    const exists = sessions.value.some((item) => item.number === number);
    sessions.value = exists
      ? sessions.value.map((item) => (item.number === number ? session : item))
      : [session, ...sessions.value];
    return session;
  }

  return {
    sessions,
    loading,
    error,
    pageInfo,
    loadSessions,
    getSession,
    ensureConnected,
    createSession,
    rememberSession,
    onlyMine,
    statuses,
    sort,
    group,
    collapsedGroups,
    filterSummary,
    filtersActive,
    visibleSessions,
    sessionGroups,
    statusCounts,
    allLoaded,
    setOnlyMine,
    toggleOnlyMine,
    toggleStatus,
    setSort,
    setGroup,
    clearFilters,
    toggleGroup,
  };
});

export default useSessionsStore;
