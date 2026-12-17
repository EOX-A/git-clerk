<script setup>
import { computed, ref } from "vue";
import ChatFileDiff from "./ChatFileDiff.vue";
import ChatIcon from "./ChatIcon.vue";
import { splitFilePath } from "@/helpers/chat-dummy.js";
import { matchesFilePath } from "@/helpers/file-editor.js";

const props = defineProps({
  files: { type: Array, default: () => [] },
  stage: { type: String, default: "saved" },
  pathTemplate: { type: String, default: null },
  pending: Boolean,
  summaryOnly: Boolean,
  onOpenFile: { type: Function, default: null },
  turnDiff: { type: Object, default: null },
});

const showDiff = ref(false);
const expanded = ref(new Set());

// Map the current file-card lifecycle stage to a human-readable header title; never claim Saved for incomplete or failed turns.
const label = computed(
  () =>
    ({
      generating: "Generating files",
      generated: "Generated files",
      review: "Suggested edits",
      publishing: "Saving files",
      failed: "Files not saved",
      unconfirmed: "Save unconfirmed",
      stopped: "Generation stopped",
      saved: "Saved files",
    })[props.stage] || "Generated files",
);

/**
 * Check whether a generated file path matches the preset's templated `outputFile`
 * pattern (for example `<id>.md`) so the card can wrap long generated filenames.
 *
 * @param {string} path - Workspace-relative file path to test.
 * @returns {boolean} True when a path template is configured and matches `path`.
 */
const usesTemplate = (path) =>
  props.pathTemplate && matchesFilePath(path, props.pathTemplate);

/**
 * Compute the badge label for an expandable file row according to the card's
 * publication stage and whether the file's streamed content has arrived.
 *
 * @param {{ path: string, content?: unknown, status?: string }} file - Generated file entry.
 * @returns {string} Status badge text (`"Saved"`, `"Saving"`, `"Incomplete"`, or `"Generated"`).
 */
const fileStatus = (file) =>
  props.stage === "saved" || props.stage === "review"
    ? file.status || "Saved"
    : props.stage === "publishing"
      ? "Saving"
      : file.content === undefined
        ? "Incomplete"
        : "Generated";

/**
 * Compute the badge label for a compact `summaryOnly` file row when the workspace
 * preview renders the file content directly beside the chat.
 *
 * @param {{ path: string, status?: string }} file - Summary file entry.
 * @returns {string | undefined} Stage-specific status badge text.
 */
const summaryStatus = (file) =>
  ({
    publishing: "Saving",
    stopped: "Stopped",
    failed: "Not saved",
    unconfirmed: "Unconfirmed",
  })[props.stage] || file.status;

/**
 * Format a file's raw string or JSON content for inline preview, capping output
 * at 50,000 characters to keep the DOM responsive on large files.
 *
 * @param {{ content?: unknown }} file - File object containing string or JSON content.
 * @returns {string} Formatted plain-text preview truncated to 50,000 characters.
 */
const preview = (file) =>
  // Cap the on-demand preview at 50,000 characters so huge payloads do not stall rendering.
  (typeof file.content === "string"
    ? file.content
    : JSON.stringify(file.content, null, 2)
  ).slice(0, 50000);

/**
 * Record whether a file row's `<details>` disclosure is open so its preview body
 * mounts lazily on demand.
 *
 * @param {string} path - File path whose disclosure state changed.
 * @param {boolean} open - True when the `<details>` element is open.
 * @returns {void}
 */
const toggleMethod = (path, open) => {
  const next = new Set(expanded.value);
  if (open) next.add(path);
  else next.delete(path);
  expanded.value = next;
};
</script>

<template>
  <section
    aria-label="Generated file changes"
    class="mt-3 min-w-0 overflow-hidden rounded-xl border border-border-soft bg-elev"
  >
    <!-- Card header with stage icon, status label, and file count badge -->
    <div
      class="flex items-center gap-2 border-b border-border-soft bg-surface/60 px-3 py-2.5"
    >
      <ChatIcon
        :name="stage === 'saved' ? 'check-circle' : 'files'"
        class="size-4 text-primary"
      />
      <span class="flex-1 text-ui font-medium">{{ label }}</span>
      <span
        class="rounded bg-hover px-1.5 py-0.5 text-meta tabular-nums text-muted"
        >{{ pending ? 1 : files.length }}</span
      >
    </div>

    <!-- Pending placeholder row showing the configured output path template before a filename arrives -->
    <div v-if="pending" class="flex items-center gap-2 px-3 py-2.5">
      <ChatIcon name="file" class="size-3.5 shrink-0 text-muted" />
      <span
        class="min-w-0 flex-1 font-mono text-[12px] text-muted [overflow-wrap:anywhere]"
      >
        {{ pathTemplate }}
      </span>
      <span
        class="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[10px] font-medium text-muted"
      >
        Generating
      </span>
    </div>

    <!-- Compact file list used when new-session file content is already shown in the workspace preview -->
    <ul
      v-else-if="summaryOnly"
      class="nav-scrollbar max-h-[360px] overflow-y-auto overscroll-contain"
    >
      <li
        v-for="file in files"
        :key="file.path"
        class="flex items-center gap-2 border-b border-border-soft px-3 py-2.5 last:border-0"
      >
        <ChatIcon name="file" class="size-3.5 shrink-0 text-muted" />
        <button
          v-if="stage === 'saved' && onOpenFile"
          type="button"
          :aria-label="`Open file ${file.path}`"
          class="min-w-0 flex-1 text-left font-mono text-[12px] text-primary hover:underline [overflow-wrap:anywhere]"
          @click="onOpenFile(file.path)"
        >
          {{ file.path }}
        </button>
        <span
          v-else
          class="min-w-0 flex-1 font-mono text-[12px] [overflow-wrap:anywhere]"
          >{{ file.path }}</span
        >
        <span
          class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
          :class="
            stage === 'saved'
              ? 'bg-add-bg text-add-fg'
              : 'bg-surface text-muted'
          "
          >{{ summaryStatus(file) }}</span
        >
      </li>
    </ul>

    <!-- Expandable file rows with on-demand plain-text/JSON preview and workspace link -->
    <div
      v-else
      class="nav-scrollbar max-h-[360px] overflow-y-auto overscroll-contain"
    >
      <details
        v-for="file in files"
        :key="file.path"
        class="group border-b border-border-soft last:border-0"
        @toggle="toggleMethod(file.path, $event.target.open)"
      >
        <summary
          class="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 hover:bg-hover focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden"
        >
          <ChatIcon
            name="chev-right"
            class="size-3.5 text-muted transition-transform group-open:rotate-90"
          />
          <span class="min-w-0 flex-1" :title="file.path">
            <span
              class="block font-mono text-[12px] font-medium"
              :class="
                usesTemplate(file.path)
                  ? '[overflow-wrap:anywhere]'
                  : 'truncate'
              "
              >{{ splitFilePath(file.path).name }}</span
            >
            <span
              v-if="!usesTemplate(file.path)"
              class="block truncate font-mono text-[10.5px] text-muted"
              >{{ splitFilePath(file.path).dir }}</span
            >
          </span>
          <span
            class="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
            :class="
              stage === 'saved'
                ? 'bg-add-bg text-add-fg'
                : 'bg-surface text-muted'
            "
          >
            {{
              stage === "generating" && file.content === undefined
                ? "Generating"
                : fileStatus(file)
            }}
          </span>
        </summary>

        <!-- Lazy-mounted file content preview and Open file button -->
        <div
          v-if="expanded.has(file.path)"
          class="border-t border-border-soft bg-bg"
        >
          <p
            v-if="usesTemplate(file.path)"
            class="px-3 pt-2 font-mono text-meta text-muted [overflow-wrap:anywhere]"
          >
            {{ file.path }}
          </p>
          <pre
            v-if="file.content !== undefined"
            tabindex="0"
            :aria-label="`File preview of ${file.path}`"
            class="nav-scrollbar max-h-64 overflow-auto p-3 font-mono text-[11px] leading-5 text-text"
          ><code>{{ preview(file) }}</code></pre>
          <p v-else class="p-3 text-meta text-muted">
            {{
              stage === "generating"
                ? "Receiving file content…"
                : "No file preview available."
            }}
          </p>
          <p
            v-if="file.content !== undefined && preview(file).length === 50000"
            class="px-3 pb-2 text-meta text-muted"
          >
            Preview limited to 50,000 characters.
          </p>
          <button
            v-if="
              (stage === 'saved' || file.status === 'Unsaved') && onOpenFile
            "
            type="button"
            class="m-2 rounded-md px-2 py-1 text-ui font-medium text-primary hover:bg-hover"
            @click="onOpenFile(file.path)"
          >
            Open file
          </button>
        </div>
      </details>
    </div>

    <!-- Toggle button for inline turn diff comparison after confirmed save -->
    <button
      v-if="stage === 'saved' && turnDiff"
      :aria-expanded="showDiff"
      type="button"
      class="flex w-full items-center justify-center gap-1.5 border-t border-border-soft px-3 py-2 text-ui font-medium text-primary hover:bg-hover"
      @click="showDiff = !showDiff"
    >
      <ChatIcon name="diff" class="size-4" />
      {{ showDiff ? "Hide changes" : "View changes" }}
    </button>

    <!-- Collapsible per-file diff region for changes committed in this turn -->
    <div
      v-if="showDiff"
      role="region"
      aria-label="Changes from this message"
      tabindex="0"
      class="nav-scrollbar max-h-80 overflow-auto overscroll-x-contain overscroll-y-auto"
    >
      <ChatFileDiff
        v-for="file in files"
        :key="file.path"
        :path="file.path"
        :before-sha="turnDiff.beforeSha"
        :text="turnDiff.documents?.[file.path]?.text"
      />
    </div>
  </section>
</template>
