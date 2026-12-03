import { onUnmounted, ref, watch } from "vue";

// Markdown resolves asynchronously, after the message watcher has already scrolled.
/**
 * Observe the chat message content container for asynchronous layout growth
 * (such as streaming Markdown rendering) and keep the scroll container pinned
 * to the bottom when the reader has not scrolled up.
 *
 * @param {import("vue").Ref<HTMLElement | null>} scroller - Scrollable chat viewport element ref.
 * @param {import("vue").Ref<boolean>} pinned - Reactive flag indicating whether autoscroll to bottom is active.
 * @returns {import("vue").Ref<HTMLElement | null>} Template ref to attach to the inner messages content wrapper.
 */
export default function useChatAutoscroll(scroller, pinned) {
  const content = ref(null);
  let observer;

  watch(
    content,
    (element) => {
      observer?.disconnect();
      if (!element) return;

      // Re-pin scrollTop whenever rendered message height changes while the user is at the bottom.
      observer = new ResizeObserver(() => {
        if (pinned.value && scroller.value)
          scroller.value.scrollTop = scroller.value.scrollHeight;
      });
      observer.observe(element);
    },
    { flush: "post" },
  );

  onUnmounted(() => observer?.disconnect());
  return content;
}
