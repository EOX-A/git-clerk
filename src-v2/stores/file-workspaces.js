import { defineStore } from "pinia";
import { computed, reactive, shallowReactive } from "vue";
import useGitStore from "./git.js";

export default defineStore("file-workspaces-v2", () => {
  const git = useGitStore();
  const scope = computed(() =>
    JSON.stringify([
      git.config.baseUrl,
      git.config.provider,
      git.context?.repository?.repo || git.config.repo,
      git.user.username,
    ]),
  );
  const workspaces = shallowReactive(new Map());
  const key = (number) => `${scope.value}:${number}`;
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
  function remember(number, state) {
    workspaces.set(key(number), state);
  }
  const hasEdits = (number) =>
    Boolean(number && workspaces.get(key(number))?.dirty);
  const hasAnyEdits = computed(() =>
    Array.from(workspaces.values()).some((state) => state.dirty),
  );
  return { open, remember, hasEdits, hasAnyEdits };
});
