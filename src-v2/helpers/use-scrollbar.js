import { onUnmounted, ref } from "vue";

/**
 * Track transient scrolling activity on a `.nav-scrollbar` container so the
 * custom scrollbar thumb stays visible for 900ms after the last scroll event.
 *
 * @returns {{ isScrolling: import("vue").Ref<boolean>, scrollMethod: () => void }} Reactive scrolling flag and scroll event handler.
 */
export default function useScrollbar() {
  const isScrolling = ref(false);
  let scrollTimer;

  /**
   * Mark the container as actively scrolling and reset the 900ms hide timer.
   *
   * @returns {void}
   */
  const scrollMethod = () => {
    isScrolling.value = true;
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      isScrolling.value = false;
    }, 900);
  };

  // Clear any pending timeout on component unmount to avoid late ref updates.
  onUnmounted(() => window.clearTimeout(scrollTimer));

  return { isScrolling, scrollMethod };
}
