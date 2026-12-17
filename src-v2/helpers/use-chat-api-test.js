import { onScopeDispose, ref } from "vue";

/**
 * Create a legacy console-only chat API test controller that sends a single
 * prompt at a time, logs responses or errors, and supports request cancellation.
 *
 * @param {(text: string, signal: AbortSignal) => Promise<any>} request - Async request callback accepting prompt text and an abort signal.
 * @returns {{ busy: import("vue").Ref<boolean>, sendMethod: (payload: { text: string }) => boolean, cancelMethod: () => void }} Reactive busy state and send/cancel handlers.
 */
export default function useChatApiTest(request) {
  const busy = ref(false);
  let controller;

  /**
   * Abort the active in-flight test request and immediately reset busy state.
   *
   * @returns {void}
   */
  const cancelMethod = () => {
    controller?.abort();
    controller = null;
    busy.value = false;
  };

  /**
   * Execute the test request with an isolated AbortController, guarding output
   * and state cleanup so stale/aborted runs never clobber a newer request.
   *
   * @param {string} text - Trimmed prompt text to send.
   * @param {AbortController} current - Controller instance owning this request attempt.
   * @returns {Promise<void>}
   */
  const requestMethod = async (text, current) => {
    try {
      const response = await request(text, current.signal);
      if (controller === current && !current.signal.aborted) {
        console.log("[Git Clerk chat test] Response:", response);
      }
    } catch (error) {
      if (controller === current && !current.signal.aborted) {
        console.error("[Git Clerk chat test] Request failed:", error.message);
      }
    } finally {
      // A cancelled request must not clear a newer request's busy state.
      if (controller === current) {
        controller = null;
        busy.value = false;
      }
    }
  };

  /**
   * Validate and dispatch a non-empty prompt when idle.
   *
   * @param {{ text: string }} payload - Outgoing composer payload containing raw prompt text.
   * @returns {boolean} True when the request was started, or false if empty or already busy.
   */
  const sendMethod = ({ text }) => {
    const prompt = text.trim();
    if (!prompt || busy.value) return false;

    controller = new AbortController();
    busy.value = true;
    void requestMethod(prompt, controller);
    return true;
  };

  onScopeDispose(cancelMethod);
  return { busy, sendMethod, cancelMethod };
}
