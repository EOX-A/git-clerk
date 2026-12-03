import { computed, onUnmounted, ref } from "vue";
import { useRouter } from "vue-router";
import { previewMediaType } from "./media-preview.js";
import { fetchFileSchema, getFileContent, saveFile } from "@/api/index.js";
import {
  fileConfiguration,
  formValue,
  preserveEditorLineEndings,
  initialFileMode,
  legacySession,
  filePreviewAddress,
} from "./file-editor.js";
import { validateFileMethod } from "@/methods/file-edit-view";
import { applyPublishedFile, publishedFile } from "./file-publication.js";

/**
 * Manage per-file document state across open workspace tabs, including
 * concurrent content/schema loading, background commit refreshes, in-place chat
 * publication updates, undo/redo history, schema validation, and broker saves.
 *
 * @param {import("vue").Ref<Object>} session - Active PR session metadata ref.
 * @param {import("vue").Ref<Array<{ path: string, status?: string }>>} changedFiles - Reactive list of changed files in the session.
 * @param {() => Promise<void> | void} onSaved - Callback invoked after a file save commits to refresh session metadata.
 * @param {import("vue").Ref<Object | boolean>} snackbar - Injected app toast/snackbar ref for save notifications.
 * @param {import("vue").Ref<Object | null>} [publication=ref(null)] - Confirmed chat publication cache carrying pre-verified file contents and SHAs.
 * @param {import("vue").Ref<Record<string, Object>>} [documents=ref({})] - Account- and repository-scoped reactive map of path-to-document state.
 * @returns {Object} Reactive `documents` map, `dirtyPaths` computed list, and document lifecycle methods.
 */
export default function useFileDocuments(
  session,
  changedFiles,
  onSaved,
  snackbar,
  publication = ref(null),
  documents = ref({}),
) {
  const router = useRouter();
  const controllers = new Map();

  // Track loaded documents whose current editor text diverges from the last committed snapshot.
  const dirtyPaths = computed(() =>
    Object.entries(documents.value)
      .filter(([, doc]) => doc.loaded && doc.text !== doc.savedText)
      .map(([path]) => path),
  );
  let disposed = false;

  /**
   * Load or background-refresh a file's content, schema, dynamic enums, and
   * preview URL at the active session head (or base branch for deleted files).
   *
   * @param {string} path - Repository-relative file path to load.
   * @param {{ force?: boolean, background?: boolean }} [options={}] - Reload flags (`force` bypasses cache; `background` refreshes clean docs in place).
   * @returns {Promise<void>}
   */
  const loadMethod = async (
    path,
    { force = false, background = false } = {},
  ) => {
    const existing = documents.value[path];
    if (!force && !background && (existing?.loaded || existing?.loading))
      return;

    const refreshing = background && existing?.loaded;
    const previousHead = existing?.headSha;
    controllers.get(path)?.abort();
    const controller = new AbortController();
    controllers.set(path, controller);
    const currentSession = session.value;

    if (!refreshing)
      documents.value[path] = {
        loading: true,
        loaded: false,
        error: "",
        text: "",
        savedText: "",
        mode: "source",
        meta: null,
        preview: null,
        interfaces: [],
        saving: false,
        validation: [],
        history: [],
        historyIndex: 0,
      };
    const doc = documents.value[path];

    /**
     * Verify that this load request is still current and allowed to mutate the
     * document entry without overwriting newer commits or unsaved user drafts.
     *
     * @returns {boolean} True when the response can safely apply to `doc`.
     */
    const canUpdate = () => {
      if (disposed || controller.signal.aborted) return false;

      // A delayed refresh cannot restore an older revision or overwrite a draft.
      if (session.value.headSha !== currentSession.headSha) {
        loadMethod(path, { force: force || !background, background });
        return false;
      }
      if (refreshing && (doc.saving || doc.headSha !== previousHead))
        return false;
      if (refreshing && doc.text !== doc.savedText) {
        doc.remoteChanged = true;
        return false;
      }
      return true;
    };

    try {
      // Deleted PR files no longer exist on the head branch, so read their base-branch version read-only.
      const removed =
        changedFiles.value.find((file) => file.path === path)?.status ===
        "removed";
      const readSession = removed
        ? {
            ...currentSession,
            headOwner: currentSession.owner,
            headRepo: currentSession.repo,
            headSha: currentSession.baseSha,
            branch: currentSession.baseBranch,
          }
        : currentSession;

      // Reuse already-verified chat publication content when the commit SHA matches, avoiding a redundant network fetch.
      const file =
        publishedFile(publication.value, readSession, path) ||
        (await getFileContent(readSession, path, controller.signal));
      if (!canUpdate()) return;

      if (
        !force &&
        refreshing &&
        file.sha &&
        file.sha === doc.sha &&
        removed === doc.removed
      ) {
        // An unrelated commit should not remount the editor or reload its schema.
        Object.assign(doc, {
          headSha: currentSession.headSha,
          error: "",
          refreshError: "",
          remoteChanged: false,
        });
        return;
      }

      const config = fileConfiguration(path);
      let meta = config.meta;
      let schemaError = "";
      if (meta) {
        try {
          if (!meta.schema && meta.url)
            meta.schema = await fetchFileSchema(meta.url, controller.signal);
          if (config.generateEnums)
            meta = await config.generateEnums(
              meta,
              legacySession(currentSession),
              true,
              {
                getFileDetails: (_session, relatedPath) =>
                  getFileContent(
                    currentSession,
                    relatedPath,
                    controller.signal,
                  ),
              },
            );
        } catch (cause) {
          if (controller.signal.aborted) throw cause;
          // Degrade gracefully to Source mode when a remote schema or enum request fails.
          schemaError =
            "The configured editor schema could not be loaded. Source is still available.";
          meta = { ...meta, schema: null };
        }
      }
      if (!canUpdate()) return;

      const mediaType = previewMediaType(path);
      const preview = filePreviewAddress(
        meta?.preview,
        mediaType,
        router.options.history.base,
        window.location.href,
      );

      Object.assign(doc, {
        ...file,
        text: file.text ?? "",
        savedText: file.text ?? "",
        headSha: currentSession.headSha,
        removed,
        loading: false,
        loaded: true,
        error: "",
        refreshError: "",
        remoteChanged: false,
        saved: false,
        validation: [],
        meta,
        mediaType,
        preview,
        schemaError,
        interfaces: config.interfaces,
        mode:
          refreshing && !file.unavailable && (doc.mode !== "none" || preview)
            ? doc.mode
            : initialFileMode(preview),
        history: [file.text ?? ""],
        historyIndex: 0,
      });
    } catch (cause) {
      if (!canUpdate()) return;
      if (refreshing && cause?.status !== 404)
        doc.refreshError =
          "Could not refresh this file. Showing the last loaded version.";
      else
        Object.assign(doc, {
          loading: false,
          error: "Could not load this file. It may have moved or been deleted.",
        });
    }
  };

  /**
   * Apply a confirmed chat publication directly to an already-loaded clean
   * document in place, aborting any superseded in-flight read for that path.
   *
   * @param {string} path - Repository-relative file path to update from the latest chat publication.
   * @returns {boolean} True when the published content was applied in place without reloading.
   */
  const applyPublicationMethod = (path) => {
    const applied = applyPublishedFile(
      documents.value[path],
      publishedFile(publication.value, session.value, path),
      session.value.headSha,
    );
    if (applied) controllers.get(path)?.abort();
    return applied;
  };

  /**
   * Record an editor or preview text edit on a writable document, preserving
   * original CRLF/LF line endings and appending to the 100-entry undo history.
   *
   * @param {string} path - Repository-relative file path being edited.
   * @param {string} text - Updated document text from the form, source editor, or preview iframe.
   * @returns {void}
   */
  const changeMethod = (path, text) => {
    const doc = documents.value[path];
    if (!doc?.loaded || doc.saving || !session.value.canEdit || doc.removed)
      return;

    text = preserveEditorLineEndings(text, doc.savedText);
    if (text === doc.text) return;

    doc.text = text;
    doc.validation = [];
    // Drop any redo snapshots ahead of the current pointer before recording a new edit.
    doc.history = doc.history.slice(0, doc.historyIndex + 1);
    doc.history.push(text);
    if (doc.history.length > 100) doc.history.shift();
    doc.historyIndex = doc.history.length - 1;
    doc.saved = false;
  };

  /**
   * Step backward (`-1`) or forward (`+1`) through a document's undo/redo
   * snapshot stack when the file is editable and not currently saving.
   *
   * @param {string} path - Repository-relative file path whose history should move.
   * @param {-1 | 1 | number} direction - History offset (`-1` for undo, `1` for redo).
   * @returns {void}
   */
  const historyMethod = (path, direction) => {
    const doc = documents.value[path];
    if (!doc || doc.saving || !session.value.canEdit || doc.removed) return;

    const index = doc.historyIndex + direction;
    if (index < 0 || index >= doc.history.length) return;

    doc.historyIndex = index;
    doc.text = doc.history[index];
    doc.validation = [];
  };

  /**
   * Validate a dirty document against its configured JSON Form schema (even
   * when edited in Source), commit it through the Git broker with SHA conflict
   * detection, and preserve the draft on validation or network errors.
   *
   * @param {string} path - Repository-relative file path to validate and save.
   * @returns {Promise<boolean>} Resolves true when clean or saved, or false when blocked by validation/broker failure.
   */
  const saveMethod = async (path) => {
    const doc = documents.value[path];
    if (
      !doc?.loaded ||
      doc.saving ||
      !session.value.canEdit ||
      doc.unavailable ||
      doc.removed
    )
      return false;
    if (doc.text === doc.savedText) return true;

    if (doc.schemaError) {
      doc.validation = [
        { message: "Reload the configured schema before saving this file." },
      ];
      return false;
    }

    doc.saving = true;
    doc.validation = [];
    const text = doc.text;

    try {
      // Validate against the configured JSON schema offscreen before committing, regardless of whether Editor or Source is active.
      if (doc.meta?.schema) {
        let value;
        try {
          value = formValue(text, doc.meta);
        } catch {
          doc.validation = [
            {
              message:
                "This file isn't valid JSON. Fix it in Source before saving.",
            },
          ];
          return false;
        }
        doc.validation = await validateFileMethod(
          value,
          doc.meta,
          doc.interfaces,
        );
        if (doc.validation.length) return false;
      }

      const result = await saveFile(session.value, path, text, doc.sha);
      doc.sha = result.sha;
      doc.headSha = result.commitSha;
      doc.savedText = text;
      doc.saved = true;
      doc.remoteChanged = false;
      snackbar.value = {
        text: "Changes saved",
        description: `Saved ${path} to session #${session.value.number}`,
        status: "success",
      };
      await onSaved();
      return true;
    } catch (cause) {
      // Preserve the user's unsaved text in `doc.text` when the broker reports a 409/422 SHA conflict or permission error.
      snackbar.value = {
        text:
          cause.status === 409 || cause.status === 422
            ? "The file changed in the repository. Your draft is preserved; compare it with the latest version before retrying."
            : "Could not save this file. Your draft is preserved. Check your access and try again.",
        status: "error",
      };
      return false;
    } finally {
      doc.saving = false;
    }
  };

  /**
   * Abort any in-flight request for a file path and remove its document entry
   * from the workspace store (e.g. after discarding changes or deleting/renaming).
   *
   * @param {string} path - Repository-relative file path to evict.
   * @returns {void}
   */
  const forgetMethod = (path) => {
    controllers.get(path)?.abort();
    controllers.delete(path);
    delete documents.value[path];
  };

  onUnmounted(() => {
    disposed = true;
    controllers.forEach((controller) => controller.abort());
    // Retry interrupted reads on return and release decoded media from inactive sessions.
    for (const [path, doc] of Object.entries(documents.value)) {
      if (!doc.loaded || (doc.encoding === "base64" && doc.unavailable))
        delete documents.value[path];
    }
  });

  return {
    documents,
    dirtyPaths,
    loadMethod,
    applyPublicationMethod,
    changeMethod,
    historyMethod,
    saveMethod,
    forgetMethod,
  };
}
