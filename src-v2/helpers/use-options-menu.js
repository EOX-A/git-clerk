import { nextTick, onMounted, onUnmounted, ref } from "vue";

/**
 * Manage accessible dropdown/options menu state, including outside-click and
 * focus-loss dismissal, initial menuitem focus, and roving keyboard navigation.
 *
 * @returns {Object} Template refs (`open`, `area`, `trigger`, `panel`) and menu interaction handlers (`closeMethod`, `toggleMethod`, `blurMethod`, `keyMethod`).
 */
export default function useOptionsMenu() {
  const open = ref(false);
  const area = ref(null);
  const trigger = ref(null);
  const panel = ref(null);

  /**
   * Close the options menu and optionally return keyboard focus to its trigger button.
   *
   * @param {boolean} [restore=true] - Whether to focus the trigger element after closing.
   * @returns {void}
   */
  const closeMethod = (restore = true) => {
    open.value = false;
    if (restore) trigger.value?.focus();
  };

  /**
   * Toggle the menu open or closed, focusing the first enabled `menuitem`
   * after the panel renders.
   *
   * @returns {Promise<void>}
   */
  const toggleMethod = async () => {
    if (open.value) return closeMethod();
    open.value = true;
    await nextTick();
    panel.value?.querySelector('[role="menuitem"]:not(:disabled)')?.focus();
  };

  /**
   * Dismiss the open menu without stealing focus when a pointerdown event
   * occurs outside the menu container area.
   *
   * @param {PointerEvent} event - Document-level pointerdown event.
   * @returns {void}
   */
  const outsideMethod = (event) => {
    if (open.value && !area.value?.contains(event.target)) closeMethod(false);
  };

  /**
   * Close the menu when keyboard focus moves to an element outside the menu area.
   *
   * @param {FocusEvent} event - Focusout/blur event from the menu container.
   * @returns {void}
   */
  const blurMethod = (event) => {
    if (event.relatedTarget && !area.value.contains(event.relatedTarget))
      closeMethod(false);
  };

  /**
   * Handle Escape dismissal and cyclic `ArrowDown`, `ArrowUp`, `Home`, and
   * `End` focus movement across enabled menu items.
   *
   * @param {KeyboardEvent} event - Keydown event inside the menu panel.
   * @returns {void}
   */
  const keyMethod = (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMethod();
      return;
    }

    // Collect enabled menu items dynamically so conditionally disabled actions are skipped during arrow navigation.
    const items = [
      ...panel.value.querySelectorAll('[role="menuitem"]:not(:disabled)'),
    ];
    const current = items.indexOf(document.activeElement);
    const next =
      event.key === "ArrowDown"
        ? (current + 1) % items.length
        : event.key === "ArrowUp"
          ? (current - 1 + items.length) % items.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? items.length - 1
              : null;

    if (next !== null) {
      event.preventDefault();
      items[next]?.focus();
    }
  };

  onMounted(() => document.addEventListener("pointerdown", outsideMethod));
  onUnmounted(() => document.removeEventListener("pointerdown", outsideMethod));

  return {
    open,
    area,
    trigger,
    panel,
    closeMethod,
    toggleMethod,
    blurMethod,
    keyMethod,
  };
}
