<script setup>
import { ref } from "vue";

const props = defineProps({
  width: { type: Number, required: true },
  updateWidth: { type: Function, required: true },
  minWidth: { type: Number, default: 240 },
  maxWidth: { type: Number, default: 360 },
  defaultWidth: { type: Number, default: 280 },
});

const resizing = ref(false);
let startX = 0;
let startWidth = 0;
let pointerID = null;

/**
 * Clamp the requested sidebar width between `minWidth` (240 px) and `maxWidth`
 * (360 px), round to the nearest integer pixel, and notify the parent sidebar.
 *
 * @param {number} width - Unclamped target sidebar width in CSS pixels.
 * @returns {void}
 */
const resizeMethod = (width) => {
  // Enforce the 240–360 px desktop sidebar resize bounds.
  props.updateWidth(
    Math.round(Math.min(props.maxWidth, Math.max(props.minWidth, width))),
  );
};

/**
 * Begin a pointer drag resize on primary-button pointerdown, capturing the
 * active pointer on the handle so drag updates continue outside its 7 px hit area.
 *
 * @param {PointerEvent} event - Pointerdown event on the vertical separator.
 * @returns {void}
 */
const startResizeMethod = (event) => {
  // Ignore non-primary mouse buttons or overlapping secondary pointers.
  if (event.button !== 0 || pointerID !== null) return;

  event.preventDefault();
  startX = event.clientX;
  startWidth = props.width;
  pointerID = event.pointerId;
  event.currentTarget.setPointerCapture(pointerID);
  resizing.value = true;
};

/**
 * Update the sidebar width during an active captured pointer drag based on the
 * horizontal delta from the initial pointerdown position.
 *
 * @param {PointerEvent} event - Pointermove event on the separator.
 * @returns {void}
 */
const moveResizeMethod = (event) => {
  if (event.pointerId !== pointerID) return;
  resizeMethod(startWidth + event.clientX - startX);
};

/**
 * End the active pointer drag resize on pointerup, pointercancel, or lost
 * pointer capture, releasing capture when still held.
 *
 * @param {PointerEvent} event - Pointer termination event.
 * @returns {void}
 */
const stopResizeMethod = (event) => {
  if (event.pointerId !== pointerID) return;

  if (event.currentTarget.hasPointerCapture(pointerID)) {
    event.currentTarget.releasePointerCapture(pointerID);
  }
  pointerID = null;
  resizing.value = false;
};

/**
 * Handle keyboard resizing on the separator: ArrowLeft/ArrowRight adjust by 8 px,
 * Home/End jump to min/max bounds, and Enter resets to `defaultWidth` (280 px).
 *
 * @param {KeyboardEvent} event - Keydown event on the focused separator.
 * @returns {void}
 */
const resizeKeyMethod = (event) => {
  const widths = {
    ArrowLeft: props.width - 8,
    ArrowRight: props.width + 8,
    Home: props.minWidth,
    End: props.maxWidth,
    Enter: props.defaultWidth,
  };
  if (widths[event.key] === undefined) return;

  event.preventDefault();
  resizeMethod(widths[event.key]);
};
</script>

<template>
  <!-- Accessible vertical separator for pointer and keyboard sidebar resizing -->
  <div
    role="separator"
    tabindex="0"
    aria-label="Sidebar width"
    aria-orientation="vertical"
    aria-controls="global-navigation"
    :aria-valuemin="minWidth"
    :aria-valuemax="maxWidth"
    :aria-valuenow="width"
    :aria-valuetext="`${width} pixels`"
    title="Drag to resize. Double-click or press Enter to reset."
    :data-resizing="resizing"
    :class="resizing ? 'bg-tint' : 'bg-transparent'"
    class="sidebar-resizer absolute inset-y-0 -right-[3px] z-10 w-[7px] touch-none cursor-col-resize select-none hover:bg-tint focus-visible:bg-tint"
    @pointerdown="startResizeMethod"
    @pointermove="moveResizeMethod"
    @pointerup="stopResizeMethod"
    @pointercancel="stopResizeMethod"
    @lostpointercapture="stopResizeMethod"
    @keydown="resizeKeyMethod"
    @dblclick="resizeMethod(defaultWidth)"
  >
    <span
      class="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-border-soft"
    ></span>
  </div>
</template>

<style scoped>
/* Prevent text selection while the captured pointer moves across the workspace. */
:global(body:has(.sidebar-resizer[data-resizing="true"])) {
  cursor: col-resize;
  user-select: none;
}
</style>
