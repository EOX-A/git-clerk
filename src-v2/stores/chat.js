import { defineStore } from "pinia";
import { computed, ref, shallowReactive } from "vue";
import { useRouter } from "vue-router";
import useSessionsStore from "./sessions.js";
import useFileWorkspaces from "./file-workspaces.js";
import useGitStore from "./git.js";
import {
  createChatDraftSession,
  generateSessionTitle,
  publishChatDraft,
  readSessionDraft,
  streamChat,
  uploadSessionMedia,
} from "@/api/index.js";
import { prepareChatDraft } from "@/helpers/prepare-chat-draft.js";
import { createChatConversation } from "@/helpers/chat-conversation.js";
import { chatScopeKey, getChatConfig } from "@/helpers/chat-config.js";
import { chatPrTitle } from "@/helpers/chat-output.js";
import { brokerGitUsername } from "@/api/git-broker.js";

export default defineStore("chat-v2", () => {
  const conversations = shallowReactive(new Map());
  const drafts = shallowReactive(new Map());
  const workspaces = useFileWorkspaces();
  const router = useRouter();
  const newSessionRevision = ref(0);
  const sessions = useSessionsStore();

  // Scope conversations and draft chats to the active chat preset, user account, broker URL, provider, and repository.
  const scopeKey = computed(() => {
    const { config } = useGitStore();
    const identity = [
      config.user.username,
      config.baseUrl,
      config.provider,
      config.repo,
    ].join(":");
    return `${chatScopeKey()}:${identity}`;
  });

  /**
   * Read the current composite scope key for isolating conversations across
   * chat preset, user, broker, and repository changes.
   *
   * @returns {string} Active chat store scope identifier.
   */
  const scopeMethod = () => scopeKey.value;

  /**
   * Instantiate a new reactive chat conversation wired to the Git broker,
   * agentic streaming API, and session store registration callbacks.
   *
   * @returns {{ state: Object, sendMethod: Function, retryMethod: Function, cancelMethod: Function }} Configured conversation controller.
   */
  const createConversation = () => {
    const scope = scopeMethod();
    const chatConfig = getChatConfig();

    const conversation = createChatConversation({
      connect: sessions.ensureConnected,
      generate: streamChat,
      loadDraft: readSessionDraft,
      prepare: prepareChatDraft,
      publish: publishChatDraft,
      uploadMedia: uploadSessionMedia,
      generateTitle: generateSessionTitle,
      createDraft: (identity, attempt, onProgress) => {
        const username = brokerGitUsername(useGitStore().context);
        return createChatDraftSession(
          {
            title: chatPrTitle(
              chatConfig.publishing.prTitle,
              identity,
              username,
            ),
            branchTitle: identity.title,
            body: chatConfig.publishing.prBody,
          },
          attempt,
          onProgress,
        );
      },
      onSaved: (session) => {
        // Only insert into the sidebar if the active account/repository scope has not changed during publication.
        if (scope === scopeMethod()) sessions.rememberSession(session);
        // Transfer the temporary new-session conversation under the created PR's store key so history survives navigation.
        conversations.set(`${scope}:${session.number}`, conversation);
      },
    });

    return conversation;
  };

  /**
   * Retrieve or lazily create the conversation controller for an existing
   * pull-request session number within the current scope.
   *
   * @param {number} number - Pull request session number.
   * @returns {{ state: Object, sendMethod: Function, retryMethod: Function, cancelMethod: Function }} Scoped session conversation controller.
   */
  const getConversation = (number) => {
    const key = `${scopeMethod()}:${number}`;
    if (!conversations.has(key)) conversations.set(key, createConversation());
    return conversations.get(key);
  };

  /**
   * Register an unpublished new-session conversation under a unique UUID so
   * in-app navigation and the sidebar can revisit the temporary draft.
   *
   * @param {{ state: Object }} conversation - Active new-session conversation instance.
   * @param {string} prompt - Initial user prompt text used to label the temporary draft.
   * @returns {string} Generated draft UUID for the `?draft=` route query parameter.
   */
  const registerDraft = (conversation, prompt) => {
    const id = crypto.randomUUID();
    const scope = scopeMethod();
    drafts.set(`${scope}:${id}`, {
      scope,
      id,
      prompt: prompt.trim(),
      conversation,
    });
    return id;
  };

  /**
   * Look up a registered temporary new-session draft by its UUID within the active scope.
   *
   * @param {string} id - Draft UUID from the route query.
   * @returns {{ scope: string, id: string, prompt: string, conversation: Object } | undefined} Matching draft entry, if found.
   */
  const findDraft = (id) => drafts.get(`${scopeMethod()}:${id}`);

  // Expose unpublished temporary drafts in newest-first order for the current scope.
  const temporarySessions = computed(() =>
    Array.from(drafts.values())
      .reverse()
      .filter(
        (draft) =>
          draft.scope === scopeMethod() &&
          !draft.conversation.state.publication,
      ),
  );

  /**
   * Check whether a conversation state holds an unpublished file draft or is
   * actively streaming generated file content.
   *
   * @param {Object | null | undefined} state - Reactive conversation state object.
   * @returns {boolean} True when generated or streaming files have not yet been published.
   */
  const hasUnsavedFiles = (state) => {
    if (state?.pending) return true;
    const message = state?.messages.at(-1);
    return Boolean(
      state?.busy &&
      message?.fileStage === "generating" &&
      message.files?.length,
    );
  };

  /**
   * Compute live activity and unsaved-work indicators for a session row in the sidebar.
   *
   * @param {number} number - Pull request session number.
   * @returns {{ running: boolean, unsaved: boolean }} Flags indicating active chat generation or unsaved editor/chat files.
   */
  const sessionActivity = (number) => {
    const key = `${scopeMethod()}:${number}`;
    const state = conversations.get(key)?.state;
    return {
      running: Boolean(state?.busy),
      unsaved: workspaces.hasEdits(number) || hasUnsavedFiles(state),
    };
  };

  /**
   * Navigate to the root New Session route, incrementing `newSessionRevision`
   * when already on `/` so `SessionView` resets to a fresh starter composer.
   *
   * @returns {Promise<boolean>} True if navigation succeeded, false when blocked by a route guard.
   */
  const startNewSession = async () => {
    const destination = { name: "new-session" };
    const samePage =
      router.currentRoute.value.fullPath ===
      router.resolve(destination).fullPath;
    const failure = await router.push({
      ...destination,
      force: true,
      replace: samePage,
    });
    if (failure) return false;

    if (samePage) newSessionRevision.value++;
    return true;
  };

  /**
   * Determine whether any file workspace or chat conversation across the store
   * has unsaved edits, unpublished temporary drafts, or in-flight requests.
   *
   * @returns {boolean} True when unloading the page would lose in-memory work.
   */
  const hasUnfinishedWork = () =>
    workspaces.hasAnyEdits ||
    temporarySessions.value.length > 0 ||
    Array.from(conversations.values()).some(
      ({ state }) => state.busy || state.pending,
    );

  return {
    getConversation,
    createConversation,
    registerDraft,
    findDraft,
    temporarySessions,
    sessionActivity,
    hasUnsavedFiles,
    hasUnfinishedWork,
    scopeMethod,
    startNewSession,
    newSessionRevision,
  };
});
