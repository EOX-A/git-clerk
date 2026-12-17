<script setup>
/**
 * Stepper, status spinner, error alert, and Stop / Retry / manual draft action
 * bar displayed above the composer during and after AI generation and publishing.
 */
import { computed } from "vue";
import ChatIcon from "./ChatIcon.vue";
import { getChatConfig } from "@/helpers/chat-config.js";

const props = defineProps({
  busy: Boolean,
  existingSession: Boolean,
  reviewInEditor: Boolean,
  phase: { type: String, default: "idle" },
  progress: { type: String, default: "" },
  error: { type: String, default: "" },
  canRetry: Boolean,
  canStop: Boolean,
  onRetry: { type: Function, default: null },
  onStop: { type: Function, default: null },
});

const savingEnabled = getChatConfig().publishing.enabled;

// Switch the final step label between creating a new draft PR and updating an existing session branch.
const draftAction = computed(() =>
  props.existingSession ? "Update draft" : "Create draft",
);

const steps = computed(() =>
  props.reviewInEditor
    ? ["Generate content", "Review in editor"]
    : savingEnabled
      ? ["Generate content", "Prepare files", draftAction.value]
      : ["Generate content"],
);

// Map the active phase identifier to its zero-based step index in the ordered progress list.
const step = computed(() =>
  ["generating", "preparing", "saving"].indexOf(props.phase),
);
</script>

<template>
  <div v-if="busy || error || canRetry" class="flex flex-col gap-2 text-ui">
    <!-- Ordered generation, preparation, and draft publication steps -->
    <ol
      v-if="busy && step >= 0"
      aria-label="Response progress"
      class="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta"
    >
      <li
        v-for="(label, index) in steps"
        :key="label"
        :aria-current="index === step ? 'step' : undefined"
        class="flex items-center gap-1"
        :class="index <= step ? 'text-primary' : 'text-muted'"
      >
        <ChatIcon v-if="index < step" name="check" class="size-3" />
        <span
          v-else
          class="flex size-4 items-center justify-center rounded-full border border-current text-[9px]"
          >{{ index + 1 }}</span
        >
        {{ label }}
      </li>
    </ol>

    <!-- Live activity spinner with reduced-motion fallback and Stop button -->
    <p v-if="busy" role="status" class="flex items-center gap-2 text-muted">
      <span
        aria-hidden="true"
        class="size-3 shrink-0 animate-spin rounded-full border-2 border-border border-t-primary motion-reduce:animate-none"
      />
      {{ progress || "Connecting…" }}
      <button
        v-if="canStop"
        type="button"
        class="ml-auto rounded px-2 py-1 text-primary hover:bg-hover"
        @click="onStop?.()"
      >
        Stop
      </button>
    </p>

    <!-- Error alert banner -->
    <p v-if="error" role="alert" class="text-del-fg">{{ error }}</p>

    <!-- Retry failed save or explicit manual Create/Update draft action button -->
    <button
      v-if="canRetry && !busy"
      type="button"
      class="self-start rounded-lg px-3 py-1.5 text-primary hover:bg-hover"
      @click="onRetry?.()"
    >
      {{ error ? "Retry saving draft" : draftAction }}
    </button>
  </div>
</template>
