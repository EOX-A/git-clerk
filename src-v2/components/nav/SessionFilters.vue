<script setup>
import { nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import useSessionsStore from "@/stores/sessions.js";
import { SESSION_STATUS } from "@/helpers/session-status.js";
import { SESSION_SORT_OPTIONS } from "@/helpers/session-filters.js";
import NavIcon from "@/components/nav/NavIcon.vue";
import useScrollbar from "@/helpers/use-scrollbar.js";

const props = defineProps({ visible: { type: Boolean, default: true } });

const sessionsStore = useSessionsStore();
const {
  onlyMine,
  statuses,
  sort,
  filterSummary,
  filtersActive,
  statusCounts,
  allLoaded,
  pageInfo,
  loading,
  error,
} = storeToRefs(sessionsStore);

const open = ref(false);
const { isScrolling, scrollMethod } = useScrollbar();
const filterArea = ref(null);
const trigger = ref(null);
const panel = ref(null);
const position = ref({ left: "8px", top: "8px" });
let resizeObserver;

/**
 * Clamp the fixed filter popover coordinates within the viewport with an 8 px
 * safety margin whenever the popover opens or the sidebar/window resizes.
 *
 * @returns {void}
 */
const positionPanelMethod = () => {
  if (!open.value || !panel.value) return;

  const bounds = trigger.value.getBoundingClientRect();
  const panelBounds = panel.value.getBoundingClientRect();

  // Keep the popover anchored near the trigger while preventing horizontal or vertical viewport overflow.
  position.value = {
    left: `${Math.max(8, Math.min(bounds.left - 8, window.innerWidth - panelBounds.width - 8))}px`,
    top: `${Math.max(8, Math.min(bounds.bottom + 6, window.innerHeight - panelBounds.height - 8))}px`,
  };
};

/**
 * Close the session filter and sort popover, optionally returning keyboard
 * focus to the sliders trigger button.
 *
 * @param {boolean} [restoreFocus=false] - True to restore focus to `trigger`.
 * @returns {void}
 */
const closeMethod = (restoreFocus = false) => {
  open.value = false;
  if (restoreFocus) trigger.value?.focus();
};

/**
 * Toggle the session filter popover open or closed, computing its viewport
 * position and focusing the active scope radio button when opened.
 *
 * @returns {Promise<void>}
 */
const toggleMethod = async () => {
  if (open.value) return closeMethod(true);

  open.value = true;
  await nextTick();
  positionPanelMethod();
  panel.value?.querySelector('input[name="session-scope"]:checked')?.focus();
};

/**
 * Close the filter popover when a pointerdown event lands outside the filter
 * header and popover container.
 *
 * @param {PointerEvent} event - Document pointerdown event.
 * @returns {void}
 */
const outsideMethod = (event) => {
  if (!filterArea.value?.contains(event.target)) closeMethod();
};

/**
 * Close the filter popover when keyboard focus moves to an element outside
 * the filter container.
 *
 * @param {FocusEvent} event - Focusout event from `filterArea`.
 * @returns {void}
 */
const blurMethod = (event) => {
  if (event.relatedTarget && !filterArea.value?.contains(event.relatedTarget))
    closeMethod();
};

/**
 * Reset all session scope, status, and sort filters to their defaults and
 * return focus to the filter popover trigger button.
 *
 * @returns {Promise<void>}
 */
const clearMethod = async () => {
  sessionsStore.clearFilters();
  await nextTick();
  trigger.value?.focus();
};

watch(
  () => props.visible,
  (visible) => {
    if (!visible) closeMethod();
  },
);

onMounted(() => {
  document.addEventListener("pointerdown", outsideMethod);
  window.addEventListener("resize", positionPanelMethod);
  resizeObserver = new ResizeObserver(positionPanelMethod);
  resizeObserver.observe(filterArea.value);
});

onUnmounted(() => {
  document.removeEventListener("pointerdown", outsideMethod);
  window.removeEventListener("resize", positionPanelMethod);
  resizeObserver?.disconnect();
});
</script>

<template>
  <div ref="filterArea" class="shrink-0" @focusout="blurMethod">
    <!-- Section heading and filter popover trigger button -->
    <div class="flex items-center gap-1 pt-2.5 pr-2 pb-1 pl-[18px]">
      <h2 class="flex-1 text-meta font-medium text-muted">Sessions</h2>
      <button
        ref="trigger"
        type="button"
        aria-label="Filter and sort sessions"
        title="Filter and sort"
        aria-haspopup="dialog"
        aria-controls="session-filter-panel"
        :aria-expanded="open"
        :class="open || filtersActive ? 'bg-hover text-text' : 'text-muted'"
        class="relative flex size-11 items-center justify-center rounded-[7px] hover:bg-hover hover:text-text workspace:size-7"
        @click="toggleMethod"
        @keydown.down.prevent="!open && toggleMethod()"
        @keydown.up.prevent="!open && toggleMethod()"
      >
        <NavIcon name="sliders" class="size-4" />
        <span
          v-if="filtersActive"
          aria-hidden="true"
          class="absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-2 ring-sidebar"
        ></span>
      </button>
    </div>

    <!-- Active filter summary pill with one-click clear button -->
    <div v-if="filtersActive" class="px-2 pt-0.5 pb-1.5">
      <div
        class="flex min-h-7 items-center gap-1.5 rounded-lg bg-elev pr-[3px] pl-2.5 ring-1 ring-border-soft"
      >
        <span
          :title="filterSummary"
          class="min-w-0 flex-1 truncate text-meta font-medium"
          >{{ filterSummary }}</span
        >
        <button
          type="button"
          aria-label="Clear filters and sorting"
          title="Clear filters"
          class="flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text workspace:size-[22px]"
          @click="clearMethod"
        >
          <NavIcon name="x" class="size-[13px]" />
        </button>
      </div>
    </div>

    <!-- Dismissible filter and sort dialog popover -->
    <div
      v-if="open"
      id="session-filter-panel"
      ref="panel"
      role="dialog"
      aria-label="Filter and sort sessions"
      :style="position"
      :data-scrolling="isScrolling"
      class="nav-scrollbar fixed z-50 flex max-h-[calc(100dvh-16px)] w-[332px] max-w-[calc(100vw-16px)] flex-col gap-4 overflow-y-auto rounded-2xl border border-border bg-elev p-4 shadow-menu"
      @scroll.passive="scrollMethod"
      @keydown.esc.stop.prevent="closeMethod(true)"
    >
      <!-- Session ownership scope radios (My sessions vs. All sessions) -->
      <fieldset>
        <legend class="mb-1.5 text-meta font-semibold text-muted">
          Sessions
        </legend>
        <div class="flex flex-col gap-1">
          <label
            v-for="option in [
              { value: true, label: 'My sessions' },
              { value: false, label: 'All sessions' },
            ]"
            :key="String(option.value)"
            class="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-1 text-ui hover:bg-hover workspace:min-h-8"
          >
            <input
              type="radio"
              name="session-scope"
              :value="String(option.value)"
              :checked="onlyMine === option.value"
              class="size-4 shrink-0 accent-primary"
              @change="sessionsStore.setOnlyMine(option.value)"
            />
            <span>{{ option.label }}</span>
          </label>
        </div>
      </fieldset>

      <!-- Multi-select PR status chips with live counts from loaded pages -->
      <div>
        <h3
          id="session-status-label"
          class="mb-2 text-meta font-semibold text-muted"
        >
          Status
        </h3>
        <div
          role="group"
          aria-labelledby="session-status-label"
          class="flex flex-wrap gap-1.5"
        >
          <button
            v-for="(status, value) in SESSION_STATUS"
            :key="value"
            type="button"
            :aria-label="status.label"
            :aria-describedby="pageInfo ? `status-count-${value}` : undefined"
            :aria-pressed="statuses.includes(value)"
            :class="
              statuses.includes(value)
                ? 'border-primary bg-tint text-text'
                : 'border-border bg-elev text-text'
            "
            class="inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-ui hover:border-primary workspace:min-h-8"
            @click="sessionsStore.toggleStatus(value)"
          >
            <NavIcon
              :name="status.icon"
              :class="status.color"
              class="size-3.5 shrink-0"
            />
            <span class="whitespace-nowrap">{{ status.label }}</span>
            <span
              v-if="loading && !pageInfo"
              aria-hidden="true"
              class="file-placeholder h-3 w-[2ch] shrink-0 rounded"
            />
            <span
              v-else
              :id="`status-count-${value}`"
              class="min-w-[2ch] text-center font-semibold tabular-nums"
              >{{ pageInfo ? statusCounts[value] : "—" }}</span
            >
          </button>
        </div>
      </div>

      <!-- Sort order radio group -->
      <fieldset>
        <legend class="mb-1.5 text-meta font-semibold text-muted">
          Sort by
        </legend>
        <div class="flex flex-col gap-1">
          <label
            v-for="option in SESSION_SORT_OPTIONS"
            :key="option.value"
            class="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-1 text-ui hover:bg-hover workspace:min-h-8"
          >
            <input
              type="radio"
              name="session-sort"
              :value="option.value"
              :checked="sort === option.value"
              class="size-4 shrink-0 accent-primary"
              @change="sessionsStore.setSort(option.value)"
            />
            <span>{{ option.label }}</span>
          </label>
        </div>
      </fieldset>

      <!-- Grouping is deferred until organization support is available. -->
      <p v-if="!allLoaded" role="status" class="text-meta text-muted">
        {{
          error
            ? "Could not load more sessions. Retry in the session list."
            : pageInfo
              ? "Counts and sorting reflect the sessions loaded so far."
              : "Loading session counts…"
        }}
      </p>
    </div>
  </div>
</template>
