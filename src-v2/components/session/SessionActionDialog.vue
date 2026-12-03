<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from "vue";
import { updateSessionDetails } from "@/api/index.js";
import { canSubmitSession } from "@/helpers/session-checks.js";

const props = defineProps({
  session: { type: Object, required: true },
  action: { type: String, required: true },
  onClose: { type: Function, required: true },
  onUpdated: { type: Function, required: true },
});

const dialog = ref(null);
const titleInput = ref(null);
const cancelButton = ref(null);
const title = ref(props.session.title);
const message = ref("");
const busy = ref(false);
const error = ref("");

const labels = {
  rename: "Rename session",
  delete: "Delete session",
  review: "Submit for review",
};

// Gate submission on the session's management, deletion, or CI/draft readiness permissions.
const allowed = computed(() =>
  props.action === "rename"
    ? props.session.canManage &&
      Boolean(title.value.trim()) &&
      title.value.trim() !== props.session.title
    : props.action === "delete"
      ? props.session.canDelete
      : canSubmitSession(props.session),
);

let previousFocus;

/**
 * Dismiss the action dialog when no broker update request is currently running.
 *
 * @returns {void}
 */
const closeMethod = () => {
  if (!busy.value) props.onClose();
};

/**
 * Execute the selected session action (`"rename"`, `"review"`, or `"delete"`)
 * through the Git broker API, refreshing the parent session state on both
 * success and failure so UI permissions stay synchronized.
 *
 * @returns {Promise<void>}
 */
const submitMethod = async () => {
  if (busy.value || !allowed.value) return;

  busy.value = true;
  error.value = "";

  try {
    const value =
      props.action === "rename"
        ? title.value
        : props.action === "review"
          ? message.value
          : "";
    await updateSessionDetails(props.session.number, props.action, value);
    await props.onUpdated();
    props.onClose();
  } catch (cause) {
    error.value =
      cause.status === 403
        ? "The Git broker denied this action. Check your access to this session."
        : "The Git broker could not confirm the action. Check the session's current state before retrying.";
    // Reload session details after an uncertain or denied mutation so stale status is reconciled.
    await props.onUpdated();
  } finally {
    busy.value = false;
  }
};

onMounted(async () => {
  previousFocus = document.activeElement;
  dialog.value.showModal();
  await nextTick();

  // Select the existing title text for rename, or focus Cancel as the safe default for review/delete.
  if (props.action === "rename") {
    titleInput.value.focus();
    titleInput.value.select();
  } else cancelButton.value.focus();
});

onUnmounted(() => {
  if (previousFocus?.isConnected) previousFocus.focus();
});
</script>

<template>
  <!-- Modal confirmation dialog for renaming, submitting for review, or deleting a session -->
  <dialog
    ref="dialog"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="session-action-title"
    aria-describedby="session-action-description"
    :aria-busy="busy"
    class="m-auto w-[420px] max-w-[calc(100vw-32px)] rounded-2xl border border-border-soft bg-elev p-6 text-text shadow-floating backdrop:bg-scrim"
    @cancel.prevent="closeMethod"
  >
    <form @submit.prevent="submitMethod">
      <!-- Action title and contextual description -->
      <h2 id="session-action-title" class="text-base font-semibold">
        {{ action === "delete" ? "Delete this session?" : labels[action] }}
      </h2>
      <p id="session-action-description" class="mt-3 text-ui text-muted">
        <template v-if="action === 'delete'"
          >This closes session #{{ session.number
          }}<template v-if="session.headRefID">
            and deletes
            <span class="font-mono break-all"
              >{{ session.headOwner }}/{{ session.headRepo }}:{{
                session.branch
              }}</span
            ></template
          >. The session and its discussion remain in the repository.</template
        >
        <template v-else-if="action === 'review'"
          >Move draft session #{{ session.number }} into review?</template
        >
        <template v-else
          >Update the title of session #{{ session.number }}.</template
        >
      </p>

      <!-- Session title input for rename action -->
      <label v-if="action === 'rename'" class="mt-4 block text-ui"
        >Session title
        <input
          ref="titleInput"
          v-model="title"
          required
          maxlength="256"
          :disabled="busy"
          class="mt-1.5 w-full rounded-lg border border-border bg-bg px-3 py-2"
        />
      </label>

      <!-- Optional reviewer note textarea when submitting a draft for review -->
      <label v-else-if="action === 'review'" class="mt-4 block text-ui"
        >Review message <span class="text-muted">(optional)</span>
        <textarea
          v-model="message"
          rows="4"
          :disabled="busy"
          placeholder="Add a note for reviewers (replaces the PR description if provided)…"
          class="mt-1.5 w-full resize-y rounded-lg border border-border bg-bg px-3 py-2 text-ui placeholder:text-muted"
        />
      </label>

      <!-- Broker failure alert -->
      <p v-if="error" role="alert" class="mt-3 text-ui text-closed">
        {{ error }}
      </p>

      <!-- Dialog Cancel and Confirm buttons -->
      <div class="mt-6 flex justify-end gap-2">
        <button
          ref="cancelButton"
          type="button"
          :disabled="busy"
          class="rounded-lg px-3 py-2 text-ui hover:bg-hover disabled:opacity-40"
          @click="closeMethod"
        >
          Cancel
        </button>
        <button
          type="submit"
          :disabled="busy || !allowed"
          :class="
            action === 'delete'
              ? 'bg-closed text-white'
              : 'bg-primary text-on-primary'
          "
          class="rounded-lg px-3 py-2 text-ui font-semibold disabled:opacity-40"
        >
          {{ busy ? "Updating…" : labels[action] }}
        </button>
      </div>
    </form>
  </dialog>
</template>
