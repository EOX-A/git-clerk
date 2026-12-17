<script setup>
import { computed, defineAsyncComponent } from "vue";
import { Base64 } from "js-base64";
import {
  formValue,
  formText,
  repositoryFilePermalink,
} from "@/helpers/file-editor.js";
import FileIcon from "../file-browser/FileIcon.vue";
import FileSource from "./FileSource.vue";
import FilePreview from "./FilePreview.vue";
import FileSplit from "./FileSplit.vue";
import FileDiff from "./FileDiff.vue";

const FileForm = defineAsyncComponent(() => import("./FileForm.vue"));

const props = defineProps({
  path: { type: String, required: true },
  doc: { type: Object, default: null },
  session: { type: Object, default: null },
  readOnly: Boolean,
  changed: { type: Object, default: null },
  modes: { type: Array, required: true },
  onSelectMode: { type: Function, default: null },
  onClosePane: { type: Function, default: null },
  onChange: { type: Function, required: true },
  onRetry: { type: Function, required: true },
  onHistory: { type: Function, required: true },
});

const dirty = computed(
  () => props.doc?.loaded && props.doc.text !== props.doc.savedText,
);

const readOnly = computed(
  () =>
    props.readOnly ||
    Boolean(props.doc?.unavailable) ||
    !props.session?.canEdit ||
    props.changed?.status === "removed",
);

const repositoryFileUrl = computed(() =>
  repositoryFilePermalink(props.session, props.path, props.doc),
);

// Build a browser File instance for binary or SVG media previews so the preview iframe receives a transferable File object.
const mediaFile = computed(() => {
  const doc = props.doc;
  if (!doc?.mediaType || !doc.preview) return null;

  const name = props.path.split("/").at(-1);
  if (doc.mediaType === "image/svg+xml" && !doc.unavailable)
    return new File([doc.text], name, { type: doc.mediaType });

  if (doc.encoding !== "base64" || typeof doc.content !== "string") return null;

  try {
    return new File([Base64.toUint8Array(doc.content)], name, {
      type: doc.mediaType,
    });
  } catch {
    return null;
  }
});

// Parse the document text into the structured payload expected by the preview iframe (`null` when JSON is invalid).
const previewValue = computed(() => {
  try {
    if (props.doc.mediaType && !props.doc.meta?.output)
      return { file: props.doc.text };

    return props.doc.meta && !props.doc.meta.generic
      ? formValue(props.doc.text, props.doc.meta)
      : { file: props.doc.text };
  } catch {
    return null;
  }
});

/**
 * Serialize incoming preview iframe updates (`SCHEMA_DATA_PREVIEW_UPDATE`) back
 * into document text when the file is editable and not actively saving.
 *
 * @param {unknown} value - Updated structured payload or `{ file }` wrapper sent from the preview iframe.
 * @returns {void}
 */
const previewChangeMethod = (value) => {
  if (readOnly.value || props.doc.saving) return;

  if (props.doc.meta && !props.doc.meta.generic)
    props.onChange(formText(value, props.doc.meta, props.doc.text));
  else if (typeof value?.file === "string") props.onChange(value.file);
};

/**
 * Handle roving keyboard navigation (`ArrowLeft`, `ArrowRight`, `Home`, `End`)
 * across the Editor and Source mode tabs in the editing pane header.
 *
 * @param {KeyboardEvent} event - Keydown event on the mode tablist.
 * @returns {void}
 */
const tabKeyMethod = (event) => {
  const { modes, doc } = props;
  const index = modes.indexOf(doc.mode);
  const next = {
    ArrowRight: (index + 1) % modes.length,
    ArrowLeft: (index + modes.length - 1) % modes.length,
    Home: 0,
    End: modes.length - 1,
  }[event.key];
  if (next === undefined) return;

  event.preventDefault();
  props.onSelectMode(modes[next]);
  event.currentTarget.querySelectorAll('[role="tab"]')[next].focus();
};
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col">
    <!-- Explicit saved PR patch view ("View changes") -->
    <FileDiff v-if="doc?.diff" :session="session" :path="path" />

    <!-- Initial document loading skeleton -->
    <div
      v-else-if="!doc || doc.loading"
      role="status"
      aria-label="Loading file"
      class="space-y-5 p-6 motion-safe:animate-pulse"
    >
      <div
        v-for="n in 8"
        :key="n"
        class="h-3 rounded bg-hover"
        :class="n % 2 ? 'w-3/5' : 'w-4/5'"
      />
    </div>

    <!-- Fatal file fetch error with retry action -->
    <div v-else-if="doc.error" role="alert" class="p-6 text-ui text-closed">
      {{ doc.error }}
      <button type="button" class="underline" @click="onRetry">Retry</button>
    </div>

    <!-- Unavailable file notice (binary/non-UTF-8 or > 1 MiB without a supported media preview) -->
    <p v-else-if="doc.unavailable && !mediaFile" class="p-6 text-ui text-muted">
      {{ doc.unavailable }}
      <a
        v-if="repositoryFileUrl"
        :href="repositoryFileUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="text-link underline underline-offset-2"
        >Open it in the repository.</a
      >
    </p>

    <!-- Loaded file workspace: status banners and split editing/preview panes -->
    <template v-else>
      <!-- Non-fatal background refresh error banner -->
      <p
        v-if="doc.refreshError"
        role="alert"
        class="px-4 py-2 text-ui text-warn"
      >
        {{ doc.refreshError }}
        <button type="button" class="underline" @click="onRetry">Retry</button>
      </p>

      <!-- Notice shown when the remote branch head advanced while local edits were unsaved -->
      <p
        v-if="doc.remoteChanged"
        role="status"
        class="border-b border-border-soft px-4 py-2 text-meta text-warn"
      >
        The branch changed in the repository. Your local draft has been
        preserved.
      </p>

      <!-- Schema or dynamic enum loading error banner -->
      <p
        v-if="doc.schemaError"
        role="alert"
        class="px-4 py-2 text-ui text-warn"
      >
        {{ doc.schemaError }}
        <button type="button" class="underline" @click="onRetry">Retry</button>
      </p>

      <!-- Deleted file notice when inspecting the read-only base version -->
      <p
        v-if="changed?.status === 'removed'"
        class="border-b border-border-soft px-4 py-2 text-meta text-muted"
      >
        This file was deleted in this session. Showing its base version.
      </p>

      <!-- Resizable split layout combining the Editor/Source pane and iframe Preview -->
      <FileSplit :side="doc.mode !== 'none'" :preview="Boolean(doc.preview)">
        <!-- Left editing pane: Editor / Source tabs and active editor view -->
        <template #side>
          <section
            id="file-edit-pane"
            aria-label="File editing pane"
            tabindex="-1"
            class="flex min-h-0 flex-1 flex-col bg-bg"
          >
            <!-- 40 px editing pane header aligned with the Preview pane header -->
            <div
              class="flex h-10 shrink-0 items-center justify-between border-b border-border bg-ws-nav px-2"
            >
              <!-- Editor / Source mode tabs when a non-generic JSON schema is configured -->
              <div
                v-if="modes.length > 1 && onSelectMode"
                role="tablist"
                aria-label="Editing mode"
                class="-mb-px flex self-stretch pt-1"
                @keydown="tabKeyMethod"
              >
                <button
                  v-for="mode in modes"
                  :id="`file-mode-${mode}`"
                  :key="mode"
                  type="button"
                  role="tab"
                  :aria-selected="doc.mode === mode"
                  aria-controls="file-mode-content"
                  :tabindex="doc.mode === mode ? 0 : -1"
                  class="rounded-t-md border border-transparent px-3.5 text-xs font-medium text-muted hover:text-text focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-selected:border-border aria-selected:border-b-bg aria-selected:bg-bg aria-selected:text-text"
                  @click="onSelectMode(mode)"
                >
                  {{ mode === "editor" ? "Editor" : "Source" }}
                </button>
              </div>

              <!-- Static Source label when no structured schema editor is available -->
              <span v-else class="px-2 text-xs font-medium">Source</span>

              <!-- Close button to collapse the editing pane back to full-width Preview -->
              <button
                type="button"
                v-if="doc.preview && onClosePane"
                :aria-label="`Close ${doc.mode} pane and show preview`"
                title="Close pane and show preview"
                class="inline-flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-text focus-visible:outline-2 focus-visible:outline-primary"
                @click="onClosePane()"
              >
                <FileIcon name="close" />
              </button>
            </div>

            <!-- Active editing surface: eox-jsonform Editor or line-numbered Source textarea -->
            <div
              id="file-mode-content"
              :role="modes.length > 1 && onSelectMode ? 'tabpanel' : undefined"
              :aria-labelledby="
                modes.length > 1 && onSelectMode
                  ? `file-mode-${doc.mode}`
                  : undefined
              "
              class="flex min-h-0 flex-1 flex-col"
            >
              <FileForm
                v-if="doc.mode === 'editor' && doc.meta?.schema"
                :text="doc.text"
                :meta="doc.meta"
                :interfaces="doc.interfaces"
                :read-only="readOnly || doc.saving"
                :on-change="onChange"
              />

              <FileSource
                v-else
                :path="path"
                :text="doc.text"
                :read-only="readOnly || doc.saving"
                :on-change="onChange"
              />
            </div>
          </section>
        </template>

        <!-- Right preview pane: two-way postMessage iframe preview -->
        <template #preview>
          <FilePreview
            v-if="doc.preview"
            :key="doc.preview"
            :url="doc.preview"
            :path="path"
            :session="session"
            :value="previewValue"
            :media-file="mediaFile"
            :dirty="dirty"
            :read-only="readOnly || doc.saving"
            :undo="doc.historyIndex > 0"
            :redo="doc.historyIndex < doc.history.length - 1"
            :on-change="previewChangeMethod"
            :on-undo="() => onHistory(-1)"
            :on-redo="() => onHistory(1)"
          />
        </template>
      </FileSplit>
    </template>
  </div>
</template>
