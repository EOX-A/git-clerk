import { computed, ref, watch } from "vue";
import { getDummyMessages } from "./chat-dummy.js";
import useChatApiTest from "./use-chat-api-test.js";

/**
 * Legacy console-only session chat composable that resets sample messages on
 * session switches, blocks sends when closed or merged, and forwards prompts
 * through `useChatApiTest`.
 *
 * @param {import("vue").Ref<{ number?: number, status?: string } | null>} session - Active session ref watched for PR number and read-only status changes.
 * @param {(text: string, signal: AbortSignal) => Promise<any>} request - Test request function passed to `useChatApiTest`.
 * @returns {{ messages: import("vue").Ref<Array<Object>>, busy: import("vue").Ref<boolean>, sendMethod: (payload: Object) => boolean }} Reactive message list, busy flag, and send handler.
 */
export default function useSessionChat(session, request) {
  const messages = ref([]);
  const readOnly = computed(() =>
    ["closed", "merged"].includes(session.value?.status),
  );
  const {
    busy,
    sendMethod: sendTestMethod,
    cancelMethod,
  } = useChatApiTest(request);
  let nextID = 0;

  // Cancel any in-flight test request and reload sample messages whenever the active session number changes.
  watch(
    () => session.value?.number,
    () => {
      cancelMethod();
      messages.value = getDummyMessages();
    },
    { immediate: true },
  );

  // Abort active requests immediately if the session transitions to a closed or merged state.
  watch(readOnly, (value) => {
    if (value) cancelMethod();
  });

  /**
   * Append a local user message (with attachment metadata and model choice) and
   * trigger the console test request when the session is editable and idle.
   *
   * @param {{ text: string, attachments?: Array<File>, model?: string, automation?: any }} payload - Composer submission payload.
   * @returns {boolean} True when accepted and dispatched, or false when read-only, empty, or busy.
   */
  const sendMethod = ({ text, attachments = [], model, automation }) => {
    if (readOnly.value || !sendTestMethod({ text })) return false;

    messages.value.push({
      id: `user-${++nextID}`,
      role: "user",
      text: text.trim(),
      // Attachments and model selections remain local during this text-only test.
      attachments: attachments.map(({ name, size, type }) => ({
        name,
        size,
        type,
      })),
      model,
      automation,
    });
    return true;
  };

  return { messages, busy, sendMethod };
}
