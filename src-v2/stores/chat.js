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
  const scopeMethod = () => scopeKey.value;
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
        if (scope === scopeMethod()) sessions.rememberSession(session);
        conversations.set(`${scope}:${session.number}`, conversation);
      },
    });
    return conversation;
  };
  const getConversation = (number) => {
    const key = `${scopeMethod()}:${number}`;
    if (!conversations.has(key)) conversations.set(key, createConversation());
    return conversations.get(key);
  };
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
  const findDraft = (id) => drafts.get(`${scopeMethod()}:${id}`);
  const temporarySessions = computed(() =>
    Array.from(drafts.values())
      .reverse()
      .filter(
        (draft) =>
          draft.scope === scopeMethod() &&
          !draft.conversation.state.publication,
      ),
  );
  const hasUnsavedFiles = (state) => {
    if (state?.pending) return true;
    const message = state?.messages.at(-1);
    return Boolean(
      state?.busy &&
      message?.fileStage === "generating" &&
      message.files?.length,
    );
  };
  const sessionActivity = (number) => {
    const key = `${scopeMethod()}:${number}`;
    const state = conversations.get(key)?.state;
    return {
      running: Boolean(state?.busy),
      unsaved: workspaces.hasEdits(number) || hasUnsavedFiles(state),
    };
  };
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
