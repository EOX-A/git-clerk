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

  /**
   * Ensure the Git broker context is initialized once, deduplicating concurrent
   * startup calls from the sidebar and directly opened session views.
   *
   * @returns {Promise<void>} Resolves when the broker context is loaded into `useGitStore()`.
   */
  async function ensureConnected() {
    if (useGitStore().context) return;

    // The sidebar and a directly opened session can initialize at the same time.
    if (!connecting)
      connecting = connectGitBroker().finally(() => {
        connecting = null;
      });
    await connecting;
  }

  /**
   * Sequentially fetch all pages of pull-request sessions (100 per request),
   * updating the reactive list after each page and retaining `pageInfo` on partial failures for Retry.
   *
   * @param {boolean} [reset=false] - True to abort any in-flight walk, clear cached sessions, and restart from page 1.
   * @returns {Promise<void>}
   */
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

      // Walk cursor pages sequentially so each page renders immediately in the sidebar as it arrives.
      do {
        const result = await getSessionsList(
          pageInfo.value?.endCursor ?? null,
          controller.signal,
        );
        if (currentRequest !== requestID) return;

        // Deduplicate sessions by ID while merging newly arrived pages with any already-loaded details.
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

  /**
   * Set the "My sessions" ownership filter scope.
   *
   * @param {boolean} value - True to show only the current user's sessions, false for all sessions.
   * @returns {void}
   */
  function setOnlyMine(value) {
    const next = Boolean(value);
    if (onlyMine.value === next) return;
    onlyMine.value = next;
  }

  /**
   * Toggle between "My sessions" and all repository sessions.
   *
   * @returns {void}
   */
  function toggleOnlyMine() {
    return setOnlyMine(!onlyMine.value);
  }

  /**
   * Toggle a single status chip (`"draft"`, `"open"`, `"merged"`, `"closed"`) in the active filter set.
   *
   * @param {string} status - Session status tag to include or remove.
   * @returns {void}
   */
  function toggleStatus(status) {
    statuses.value = statuses.value.includes(status)
      ? statuses.value.filter((value) => value !== status)
      : [...statuses.value, status];
  }

  /**
   * Update the active session sort order.
   *
   * @param {string} value - Sort key (for example `"number"`, `"updated"`, or `"title"`).
   * @returns {void}
   */
  function setSort(value) {
    if (sort.value === value) return;
    sort.value = value;
  }

  /**
   * Update the active session grouping mode.
   *
   * @param {string} value - Grouping mode (`"none"` or a grouping dimension).
   * @returns {void}
   */
  function setGroup(value) {
    group.value = value;
  }

  /**
   * Reset all status filters, sort order, grouping mode, and collapsed groups to defaults.
   *
   * @returns {void}
   */
  function clearFilters() {
    statuses.value = [];
    sort.value = DEFAULT_SESSION_SORT;
    group.value = "none";
    collapsedGroups.value = new Set();
  }

  /**
   * Toggle the collapsed/expanded state of a session group header in the sidebar.
   *
   * @param {string} id - Group identifier to collapse or expand.
   * @returns {void}
   */
  function toggleGroup(id) {
    const closed = new Set(collapsedGroups.value);
    if (closed.has(id)) closed.delete(id);
    else closed.add(id);
    collapsedGroups.value = closed;
  }

  /**
   * Create a manual draft pull-request session via the Git broker and insert it
   * at the top of the sidebar session list.
   *
   * @param {string} name - Human-readable session title.
   * @param {Object} [attempt] - Mutable retry state tracking branch creation and PR reconciliation across retries.
   * @param {(progressText: string) => void} [onProgress] - Callback receiving user-facing creation step updates.
   * @param {Record<string, string>} [initialFiles] - Optional initial path-to-content files to seed the branch.
   * @returns {Promise<Object>} Newly created and normalized session object.
   */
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

  /**
   * Insert or update a newly created/published session at the top of the sidebar
   * list and resume background pagination if earlier pages had not finished loading.
   *
   * @param {Object} session - Normalized session object to prepend.
   * @returns {Object} The remembered session object.
   */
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

  /**
   * Fetch fresh pull-request details (commits, head SHA, checks, and review state)
   * for a single session number and synchronize the matching sidebar row.
   *
   * @param {number} number - Pull request session number to load.
   * @param {AbortSignal} [signal] - Optional abort signal tied to the caller's route or request lifecycle.
   * @returns {Promise<Object>} Detailed session object from the Git broker.
   */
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
