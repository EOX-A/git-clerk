import { defineStore } from "pinia";
import { computed, reactive, shallowReactive } from "vue";
import useGitStore from "./git.js";

export default defineStore("file-workspaces-v2", () => {
  const git = useGitStore();

  // Scope cached tabs, open documents, and undo history by broker URL, provider, repository, and username.
  const scope = computed(() =>
    JSON.stringify([
      git.config.baseUrl,
      git.config.provider,
      git.context?.repository?.repo || git.config.repo,
      git.user.username,
    ]),
  );
  const workspaces = shallowReactive(new Map());

  /**
   * Build the scoped map key for a pull-request session number.
   *
   * @param {number | string} number - Pull request session number.
   * @returns {string} Composite map key combining repository/user scope and session number.
   */
  const key = (number) => `${scope.value}:${number}`;

  /**
   * Retrieve the cached file-workspace state for a session PR or initialize a
   * fresh reactive workspace state object (ephemeral when `number` is omitted).
   *
   * @param {number | string | null} [number] - Pull request session number, or null/undefined for a temporary workspace.
   * @returns {Object} Reactive workspace state holding `files`, `tabs`, `activeID`, `documents`, drawer state, and `dirty`.
   */
  function open(number) {
    const existing = number && workspaces.get(key(number));
    if (existing) return existing;

    const state = reactive({
      files: [],
      tabs: [],
      activeID: null,
      documents: {},
      drawerOpen: false,
      drawerView: "changes",
      initialized: false,
      dirty: false,
    });

    if (number) remember(number, state);
    return state;
  }

  /**
   * Associate an existing in-memory workspace state (such as a newly published
   * draft preview) with a confirmed pull-request session number.
   *
   * @param {number | string} number - Confirmed pull request session number.
   * @param {Object} state - Reactive workspace state to store under `number`.
   * @returns {void}
   */
  function remember(number, state) {
    workspaces.set(key(number), state);
  }

  /**
   * Check whether a specific session has unsaved file edits in its cached workspace.
   *
   * @param {number | string | null | undefined} number - Pull request session number to inspect.
   * @returns {boolean} True when the session workspace has at least one dirty document.
   */
  const hasEdits = (number) =>
    Boolean(number && workspaces.get(key(number))?.dirty);

  const hasAnyEdits = computed(() =>
    Array.from(workspaces.values()).some((state) => state.dirty),
  );

  return { open, remember, hasEdits, hasAnyEdits };
});
