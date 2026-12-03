<script setup>
import { inject, onUnmounted, watch } from "vue";

const snackbar = inject("set-snackbar");
let timer;

/**
 * Clear the active auto-dismiss timeout so the toast remains visible while
 * hovered, focused, or being torn down.
 *
 * @returns {void}
 */
const pauseMethod = () => window.clearTimeout(timer);

/**
 * Cancel any pending timer and dismiss the active toast notification by resetting
 * the injected `set-snackbar` ref to `false`.
 *
 * @returns {void}
 */
const closeMethod = () => {
  pauseMethod();
  snackbar.value = false;
};

/**
 * Restart the 3.5-second auto-dismiss timer whenever a toast is shown or when
 * pointer hover and keyboard focus leave the notification card.
 *
 * @returns {void}
 */
const resumeMethod = () => {
  // Always clear any existing timeout before scheduling a fresh countdown.
  pauseMethod();
  if (snackbar.value) timer = window.setTimeout(closeMethod, 3500);
};

watch(snackbar, resumeMethod);
onUnmounted(pauseMethod);
</script>

<template>
  <!-- Polite live region anchored to the bottom-right viewport corner -->
  <div
    role="status"
    aria-live="polite"
    aria-atomic="true"
    class="pointer-events-none fixed right-4 bottom-[max(24px,env(safe-area-inset-bottom))] left-4 z-[70] sm:right-6 sm:left-auto sm:w-[360px]"
  >
    <Transition
      enter-active-class="transition duration-200 ease-out motion-reduce:transition-none"
      enter-from-class="translate-y-2 opacity-0"
      leave-active-class="transition duration-150 ease-in motion-reduce:transition-none"
      leave-to-class="translate-y-2 opacity-0"
    >
      <!-- Toast card: pauses auto-dismiss on pointer hover or keyboard focus -->
      <div
        v-if="snackbar"
        class="pointer-events-auto flex items-start gap-3 rounded-xl border border-border-soft bg-elev p-3.5 shadow-floating"
        @mouseenter="pauseMethod"
        @mouseleave="resumeMethod"
        @focusin="pauseMethod"
        @focusout="resumeMethod"
      >
        <!-- Status badge icon (error alert vs. success checkmark) -->
        <span
          :class="
            snackbar.status === 'error'
              ? 'bg-closed/10 text-closed'
              : 'bg-open/10 text-open'
          "
          class="flex size-8 shrink-0 items-center justify-center rounded-full"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
            class="size-[18px]"
          >
            <circle cx="12" cy="12" r="9" />
            <path v-if="snackbar.status === 'error'" d="M12 7v6m0 4h.01" />
            <path v-else d="m8 12 2.5 2.5L16 9" />
          </svg>
        </span>

        <!-- Primary notification message and optional monospace description -->
        <div class="min-w-0 flex-1 self-center">
          <p class="text-ui font-semibold text-text">{{ snackbar.text }}</p>
          <p
            v-if="snackbar.description"
            :title="snackbar.description"
            class="mt-0.5 truncate font-mono text-meta text-muted"
          >
            {{ snackbar.description }}
          </p>
        </div>

        <!-- Manual dismiss button -->
        <button
          type="button"
          aria-label="Dismiss notification"
          title="Dismiss"
          class="-mt-0.5 -mr-0.5 flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text"
          @click="closeMethod"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.75"
            stroke-linecap="round"
            aria-hidden="true"
            class="size-4"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
    </Transition>
  </div>
</template>
