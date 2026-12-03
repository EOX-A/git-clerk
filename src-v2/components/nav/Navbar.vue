<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import NavIcon from "@/components/nav/NavIcon.vue";
import SessionList from "@/components/nav/SessionList.vue";
import SessionFilters from "@/components/nav/SessionFilters.vue";
import SidebarResizeHandle from "@/components/nav/SidebarResizeHandle.vue";
import useChatStore from "@/stores/chat.js";
import useGitStore from "@/stores/git.js";

const props = defineProps({
  theme: { type: String, required: true },
  showTheme: { type: Boolean, default: true },
  updateTheme: { type: Function, required: true },
  mobileOpen: { type: Boolean, default: false },
  closeSidebar: { type: Function, required: true },
});

const router = useRouter();
const gitStore = useGitStore();
const chatStore = useChatStore();
const { user } = gitStore;

// Track the 860 px workspace breakpoint to switch between the mobile modal drawer and desktop sidebar/rail.
const narrowViewport = window.matchMedia("(max-width: 859px)");
const isNarrow = ref(narrowViewport.matches);
const isCollapsed = ref(false);
const sidebarWidth = ref(280);
const isRail = computed(() => isCollapsed.value && !isNarrow.value);

const accountOpen = ref(false);
const accountLabel = computed(() =>
  props.showTheme ? "Account and appearance" : "Account",
);

const sidebar = ref(null);
const toggleButton = ref(null);
const accountArea = ref(null);
const accountButton = ref(null);
const accountPanel = ref(null);

/**
 * Close the account and appearance popover, optionally returning keyboard
 * focus to the account trigger button.
 *
 * @param {boolean} [restoreFocus=false] - True to move focus back to `accountButton`.
 * @returns {void}
 */
const closeAccountMethod = (restoreFocus = false) => {
  accountOpen.value = false;
  if (restoreFocus) accountButton.value?.focus();
};

/**
 * Toggle the account and appearance popover open or closed, moving focus to the
 * checked theme radio input (or the dialog panel itself) when opened.
 *
 * @returns {Promise<void>}
 */
const toggleAccountMethod = async () => {
  accountOpen.value = !accountOpen.value;

  if (accountOpen.value) {
    await nextTick();
    const selectedTheme = accountPanel.value?.querySelector("input:checked");
    (selectedTheme ?? accountPanel.value)?.focus();
  }
};

/**
 * Close the mobile navigation drawer on narrow viewports or toggle the desktop
 * sidebar between expanded (240–360 px) and collapsed rail (52 px) modes.
 *
 * @returns {void}
 */
const toggleSidebarMethod = () => {
  closeAccountMethod();
  if (isNarrow.value) props.closeSidebar();
  else isCollapsed.value = !isCollapsed.value;
};

/**
 * Start a fresh new-session route via the chat store, closing the mobile drawer
 * and moving keyboard focus to the main workspace container on success.
 *
 * @returns {Promise<void>}
 */
const newSessionMethod = async () => {
  closeAccountMethod();
  if (!(await chatStore.startNewSession())) return;

  if (props.mobileOpen) await props.closeSidebar();
  document.getElementById("workspace")?.focus();
};

/**
 * Navigate to a selected session PR or temporary draft route, closing the mobile
 * drawer and transferring focus to the workspace when navigation succeeds.
 *
 * @param {import("vue-router").RouteLocationRaw} destination - Target route location for the session or draft.
 * @returns {Promise<void>}
 */
const selectItemMethod = async (destination) => {
  closeAccountMethod();
  const failure = await router.push(destination);
  if (failure) return;

  if (props.mobileOpen) await props.closeSidebar();
  document.getElementById("workspace")?.focus();
};

/**
 * Dismiss the account popover when a pointerdown event occurs outside the
 * account trigger and panel container.
 *
 * @param {PointerEvent} event - Document pointerdown event.
 * @returns {void}
 */
const outsideAccountMethod = (event) => {
  if (!accountArea.value?.contains(event.target)) closeAccountMethod();
};

/**
 * Close the account popover when keyboard focus moves to an element outside
 * the account area.
 *
 * @param {FocusEvent} event - Focusout event from the account wrapper.
 * @returns {void}
 */
const accountBlurMethod = (event) => {
  // A label click briefly clears focus before focusing its radio input.
  if (
    event.relatedTarget &&
    !accountArea.value?.contains(event.relatedTarget)
  ) {
    closeAccountMethod();
  }
};

/**
 * Handle Escape and Tab keys inside the sidebar: close open popovers/drawers on
 * Escape and trap Tab focus within the modal drawer when open on narrow viewports.
 *
 * @param {KeyboardEvent} event - Keydown event on the `<aside>` navigation container.
 * @returns {void}
 */
const sidebarKeyMethod = (event) => {
  if (event.key === "Escape") {
    if (accountOpen.value) {
      event.preventDefault();
      closeAccountMethod(true);
    } else if (props.mobileOpen) {
      event.preventDefault();
      props.closeSidebar();
    }
  }

  // Keep keyboard focus inside the modal drawer while the workspace is inert.
  if (event.key !== "Tab" || !props.mobileOpen) return;

  const controls = Array.from(
    sidebar.value.querySelectorAll("button:not(:disabled), input, a[href]"),
  ).filter((element) => element.getClientRects().length);
  const first = controls[0];
  const last = controls.at(-1);

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last?.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first?.focus();
  }
};

/**
 * Synchronize narrow-viewport state when crossing the 860 px media query
 * boundary and close any open account popover or mobile drawer.
 *
 * @param {MediaQueryListEvent} event - Media query change event.
 * @returns {void}
 */
const viewportChangeMethod = (event) => {
  isNarrow.value = event.matches;
  closeAccountMethod();
  if (props.mobileOpen) props.closeSidebar();
};

watch(
  () => gitStore.showAccountMenu,
  (visible) => {
    if (!visible) closeAccountMethod();
  },
);

watch(
  () => props.mobileOpen,
  async (open) => {
    if (open) {
      await nextTick();
      toggleButton.value?.focus();
    } else closeAccountMethod();
  },
);

onMounted(() => {
  narrowViewport.addEventListener("change", viewportChangeMethod);
  document.addEventListener("pointerdown", outsideAccountMethod);
});

onUnmounted(() => {
  narrowViewport.removeEventListener("change", viewportChangeMethod);
  document.removeEventListener("pointerdown", outsideAccountMethod);
});
</script>

<template>
  <!-- Mobile backdrop scrim when the navigation drawer is open below 860 px -->
  <div
    v-if="mobileOpen"
    aria-hidden="true"
    class="fixed inset-0 z-30 bg-scrim workspace:hidden"
    @click="closeSidebar"
  ></div>

  <!-- Global navigation sidebar (280 px default, 240–360 px resizable, 52 px rail when collapsed) -->
  <aside
    id="global-navigation"
    ref="sidebar"
    :role="isNarrow ? 'dialog' : undefined"
    :aria-modal="isNarrow && mobileOpen ? true : undefined"
    aria-label="Global navigation"
    :class="[
      mobileOpen ? 'flex' : 'hidden workspace:flex',
      isRail ? 'w-rail' : 'w-sidebar',
    ]"
    :style="!isRail && !isNarrow ? { width: `${sidebarWidth}px` } : undefined"
    class="fixed inset-y-0 left-0 z-40 shrink-0 flex-col border-r border-border-soft bg-sidebar workspace:relative"
    @keydown="sidebarKeyMethod"
  >
    <nav aria-label="Sessions" class="flex h-full min-h-0 flex-col">
      <!-- Brand header and sidebar collapse / mobile close toggle button -->
      <div
        :class="
          isRail
            ? 'justify-center px-2 pt-2.5'
            : 'justify-between pt-3 pr-2.5 pb-1.5 pl-4'
        "
        class="flex items-center"
      >
        <span v-if="!isRail" class="inline-flex items-center gap-2">
          <span
            class="flex size-[22px] items-center justify-center rounded-md bg-primary text-on-primary"
          >
            <NavIcon name="branch" class="size-3.5" />
          </span>
          <span class="text-[15px] font-bold tracking-[-0.02em]"
            >Git Clerk</span
          >
        </span>
        <button
          ref="toggleButton"
          type="button"
          :aria-label="
            isNarrow
              ? 'Close sidebar'
              : isRail
                ? 'Expand sidebar'
                : 'Collapse sidebar'
          "
          :title="
            isNarrow
              ? 'Close sidebar'
              : isRail
                ? 'Expand sidebar'
                : 'Collapse sidebar'
          "
          class="flex size-11 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-hover hover:text-text workspace:size-8"
          @click="toggleSidebarMethod"
        >
          <NavIcon :name="isNarrow ? 'x' : 'panel'" />
        </button>
      </div>

      <!-- Primary New session action button -->
      <div :class="isRail ? 'px-2 pt-1' : 'px-2 pt-3.5'">
        <button
          type="button"
          aria-label="New session"
          title="New session"
          :class="
            isRail
              ? 'justify-center hover:bg-hover'
              : 'gap-2.5 px-2.5 bg-[color-mix(in_srgb,var(--gc-primary)_4%,var(--hover))] hover:bg-[color-mix(in_srgb,var(--gc-primary)_8%,var(--hover))] active:bg-[color-mix(in_srgb,var(--gc-primary)_12%,var(--hover))]'
          "
          class="flex h-11 w-full items-center rounded-control text-ui font-medium workspace:h-[38px]"
          @click="newSessionMethod"
        >
          <NavIcon name="new" class="text-primary" />
          <span v-if="!isRail">New session</span>
        </button>
      </div>

      <!-- Expanded session filters and scrollable session list (hidden in rail mode) -->
      <template v-if="!isRail">
        <div class="mt-2.5 mb-0.5 border-t border-border-soft"></div>
        <SessionFilters :visible="!isNarrow || mobileOpen" />
        <SessionList
          :on-select-session="
            (session) =>
              selectItemMethod({
                name: 'session',
                params: { sessionNumber: session.number },
              })
          "
          :on-select-draft="
            (draft) =>
              selectItemMethod({ name: 'new-session', query: { draft } })
          "
        />
      </template>
      <div v-else class="flex-1"></div>

      <!-- Bottom account profile and light/dark theme menu (shown when profile is complete) -->
      <div
        v-if="gitStore.showAccountMenu"
        :class="isRail ? 'px-2 pb-3' : 'border-t border-border-soft p-3'"
      >
        <div ref="accountArea" class="relative" @focusout="accountBlurMethod">
          <!-- Account and appearance dialog popover -->
          <div
            v-if="accountOpen"
            id="account-panel"
            ref="accountPanel"
            role="dialog"
            :aria-label="accountLabel"
            tabindex="-1"
            :class="
              isRail
                ? 'bottom-0 left-[calc(100%+10px)] w-sidebar'
                : 'right-0 bottom-[calc(100%+6px)] left-0'
            "
            class="absolute z-50 rounded-xl border border-border-soft bg-elev p-1.5 shadow-menu"
          >
            <p class="px-2 pt-1.5 pb-2 text-meta text-muted">
              @{{ user.username }}
            </p>
            <fieldset
              v-if="showTheme"
              class="mx-0.5 mb-1.5 flex gap-0.5 rounded-[10px] bg-hover p-[3px]"
            >
              <legend class="sr-only">Theme</legend>
              <label
                v-for="option in ['light', 'dark']"
                :key="option"
                class="relative flex-1 cursor-pointer"
              >
                <input
                  type="radio"
                  name="theme"
                  :value="option"
                  :checked="theme === option"
                  class="peer sr-only"
                  @change="updateTheme(option)"
                />
                <span
                  class="flex h-11 items-center justify-center gap-1.5 rounded-[7px] text-ui text-muted peer-checked:bg-elev peer-checked:text-text peer-checked:shadow-selected peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary workspace:h-7"
                >
                  <NavIcon
                    :name="option === 'light' ? 'sun' : 'moon'"
                    class="size-[15px]"
                  />
                  {{ option === "light" ? "Light" : "Dark" }}
                </span>
              </label>
            </fieldset>
          </div>

          <!-- Account menu trigger button -->
          <button
            ref="accountButton"
            type="button"
            :aria-label="accountLabel"
            :title="accountLabel"
            aria-haspopup="dialog"
            aria-controls="account-panel"
            :aria-expanded="accountOpen"
            :class="[
              isRail ? 'h-9 justify-center' : 'h-12 gap-2.5 px-2',
              accountOpen ? 'bg-hover' : '',
            ]"
            class="flex w-full items-center rounded-control text-left hover:bg-hover"
            @click="toggleAccountMethod"
          >
            <span
              aria-hidden="true"
              class="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-on-primary"
              >{{ user.name[0]?.toUpperCase() }}</span
            >
            <span v-if="!isRail" class="min-w-0 flex-1">
              <span class="block truncate text-ui font-medium">{{
                user.name
              }}</span>
              <span class="block truncate text-meta text-muted">{{
                user.email
              }}</span>
            </span>
            <NavIcon
              v-if="!isRail"
              name="chev-down"
              class="size-3.5 text-muted"
            />
          </button>
        </div>
      </div>
    </nav>

    <!-- Desktop sidebar drag/keyboard width resizer (240–360 px) -->
    <SidebarResizeHandle
      v-if="!isNarrow && !isRail"
      :width="sidebarWidth"
      :update-width="(width) => (sidebarWidth = width)"
    />
  </aside>
</template>
