import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  clampDockedWidth,
  clampFloatingBounds,
  initialFloatingBounds,
  resizeFloatingBounds,
} from "./chat-layout.js";

/**
 * Manage responsive chat panel layout state across floating, docked, and
 * below-860px mobile modes, including pointer-captured dragging, edge/corner
 * resizing, keyboard resize shortcuts, and container resize observation.
 *
 * @param {import("vue").Ref<HTMLElement | null>} container - Workspace container element ref used to bound floating/docked dimensions.
 * @param {import("vue").Ref<"chat" | "files">} [mobileView] - Optional reactive mobile panel selector toggled below 860px.
 * @returns {Object} Reactive layout state (`mode`, `style`, `bounds`, `narrow`, `dockedWidth`, `containerWidth`, `dragging`) and interaction methods.
 */
export default function useChatLayout(container, mobileView) {
  const docked = ref(false);
  const narrow = ref(false);
  const dockedWidth = ref(420);
  const containerWidth = ref(window.innerWidth);
  const containerHeight = ref(window.innerHeight);
  const customBounds = ref(null);

  // Clamp user-dragged floating bounds whenever the container shrinks, or compute initial default placement.
  const bounds = computed(() =>
    customBounds.value
      ? clampFloatingBounds(
          customBounds.value,
          containerWidth.value,
          containerHeight.value,
        )
      : initialFloatingBounds(containerWidth.value, containerHeight.value),
  );
  const dragging = ref(false);
  const mode = computed(() =>
    narrow.value ? "mobile" : docked.value ? "docked" : "floating",
  );
  const style = computed(() =>
    mode.value === "floating"
      ? {
          left: `${bounds.value.x}px`,
          top: `${bounds.value.y}px`,
          width: `${bounds.value.w}px`,
          height: `${bounds.value.h}px`,
        }
      : mode.value === "docked"
        ? { width: `${dockedWidth.value}px` }
        : {},
  );
  let stopPointer = () => {};

  /**
   * Re-read the workspace container dimensions, update the 860px mobile
   * breakpoint flag, clamp the docked sidebar width, and cancel any active drag.
   *
   * @returns {void}
   */
  const measureMethod = () => {
    if (container.value) {
      containerWidth.value = container.value.clientWidth;
      containerHeight.value = container.value.clientHeight;
    }
    narrow.value = window.innerWidth < 860;
    dockedWidth.value = clampDockedWidth(
      dockedWidth.value,
      containerWidth.value,
    );
    stopPointer();
  };

  /**
   * Restore the chat panel to its default floating placement (or mobile chat
   * view) and release any active pointer capture.
   *
   * @returns {void}
   */
  const resetMethod = () => {
    stopPointer();
    docked.value = false;
    if (mobileView) mobileView.value = "chat";
    customBounds.value = null;
  };

  /**
   * Begin a primary-button pointer interaction with explicit pointer capture on
   * the event target and automatic listener/capture cleanup on release or cancel.
   *
   * @param {PointerEvent} event - Triggering pointerdown event.
   * @param {(next: PointerEvent) => void} move - Callback invoked for matching pointermove events.
   * @returns {void}
   */
  const startPointerMethod = (event, move) => {
    if (event.button !== 0 || dragging.value) return;
    event.preventDefault();

    const target = event.currentTarget;
    const id = event.pointerId;
    // Capture the pointer on the handle element so fast drags over iframes or outside the window stay tracked.
    target.setPointerCapture(id);
    dragging.value = true;

    const moveMethod = (next) => {
      if (next.pointerId === id) move(next);
    };
    const endMethod = (next) => {
      if (next.pointerId === id) stopPointer();
    };

    stopPointer = () => {
      target.removeEventListener("pointermove", moveMethod);
      for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
        target.removeEventListener(name, endMethod);
      if (target.hasPointerCapture(id)) target.releasePointerCapture(id);
      dragging.value = false;
      stopPointer = () => {};
    };

    target.addEventListener("pointermove", moveMethod);
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
      target.addEventListener(name, endMethod);
  };

  /**
   * Start dragging the floating chat panel by its header bar, clamping the
   * translated rectangle inside the workspace container.
   *
   * @param {PointerEvent} event - Header pointerdown event.
   * @returns {void}
   */
  const startDragMethod = (event) => {
    const start = { ...bounds.value };
    const x = event.clientX,
      y = event.clientY;

    startPointerMethod(event, (next) => {
      customBounds.value = clampFloatingBounds(
        {
          ...start,
          x: start.x + next.clientX - x,
          y: start.y + next.clientY - y,
        },
        containerWidth.value,
        containerHeight.value,
      );
    });
  };

  /**
   * Start resizing the floating chat panel from one of its eight directional
   * edge or corner handles within container and minimum-size bounds.
   *
   * @param {string} direction - Compass resize direction (`"n"`, `"s"`, `"e"`, `"w"`, `"ne"`, `"nw"`, `"se"`, `"sw"`).
   * @param {PointerEvent} event - Handle pointerdown event.
   * @returns {void}
   */
  const startResizeMethod = (direction, event) => {
    const start = { ...bounds.value };
    const x = event.clientX,
      y = event.clientY;

    startPointerMethod(event, (next) => {
      customBounds.value = resizeFloatingBounds(
        start,
        direction,
        next.clientX - x,
        next.clientY - y,
        containerWidth.value,
        containerHeight.value,
      );
    });
  };

  /**
   * Start dragging the vertical divider between the docked chat panel and the
   * file workspace, clamping width to preserve minimum editor space.
   *
   * @param {PointerEvent} event - Divider pointerdown event.
   * @returns {void}
   */
  const startDockedResizeMethod = (event) => {
    const x = event.clientX,
      width = dockedWidth.value;

    startPointerMethod(event, (next) => {
      dockedWidth.value = clampDockedWidth(
        width + next.clientX - x,
        containerWidth.value,
      );
    });
  };

  /**
   * Handle keyboard resizing on the docked chat divider (`ArrowLeft`,
   * `ArrowRight`, `Home`, `End`, and `Enter` reset to 420px).
   *
   * @param {KeyboardEvent} event - Keydown event on the docked resize separator.
   * @returns {void}
   */
  const dockedKeyMethod = (event) => {
    const widths = {
      ArrowLeft: dockedWidth.value - 16,
      ArrowRight: dockedWidth.value + 16,
      Home: 320,
      End: Math.max(320, containerWidth.value - 380),
      Enter: 420,
    };
    if (widths[event.key] === undefined) return;

    event.preventDefault();
    dockedWidth.value = clampDockedWidth(
      widths[event.key],
      containerWidth.value,
    );
  };

  /**
   * Switch between floating and docked desktop chat modes (or toggle between
   * mobile Chat and Files views below 860px) and restore focus to the mode button.
   *
   * @param {boolean} value - True to dock (or show mobile chat), false to float (or show mobile files).
   * @returns {Promise<void>}
   */
  const toggleDockMethod = async (value) => {
    stopPointer();
    if (narrow.value && mobileView) mobileView.value = value ? "chat" : "files";
    else docked.value = value;

    await nextTick();
    container.value?.querySelector("[data-chat-mode-button]")?.focus();
  };

  watch(
    container,
    (element, previous, onCleanup) => {
      if (!element) return;
      measureMethod();
      const observer = new ResizeObserver(measureMethod);
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    },
    { flush: "post" },
  );

  onMounted(() => {
    resetMethod();
    measureMethod();
    window.addEventListener("resize", measureMethod);
  });

  onUnmounted(() => {
    stopPointer();
    window.removeEventListener("resize", measureMethod);
  });

  return {
    mode,
    style,
    bounds,
    narrow,
    dockedWidth,
    containerWidth,
    dragging,
    resetMethod,
    startDragMethod,
    startResizeMethod,
    startDockedResizeMethod,
    dockedKeyMethod,
    toggleDockMethod,
  };
}
