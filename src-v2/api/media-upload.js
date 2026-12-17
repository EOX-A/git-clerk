import { previewMediaType } from "../helpers/media-preview.js";
import { brokerAuthor } from "./git-broker.js";
import { getMediaUploadConfig } from "../helpers/chat-config.js";

// Maps uploaded remote URLs (e.g. raw.githubusercontent.com) to instant local
// preview URLs (blob: or /api/git/raw) so previews render with zero CDN delay.
export const mediaPreviewUrls = new Map();

/**
 * Register a mapping from a canonical remote asset URL to an instant local
 * `blob:` or broker raw preview URL.
 *
 * @param {string} url - Canonical remote URL placed in committed files (e.g. `raw.githubusercontent.com`).
 * @param {string} previewUrl - Local object URL or broker `/api/git/raw` URL for zero-delay previewing.
 * @returns {void}
 */
export function registerMediaPreview(url, previewUrl) {
  if (url && previewUrl) mediaPreviewUrls.set(url, previewUrl);
}

/**
 * Return a plain object snapshot of all registered remote-to-local media
 * preview URL mappings.
 *
 * @returns {Record<string, string>} Object mapping remote URLs to local preview URLs.
 */
export function getMediaPreviewMap() {
  return Object.fromEntries(mediaPreviewUrls);
}

const EXTENSION_MEDIA_TYPES = {
  bmp: "image/bmp",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  json: "application/json",
};

/**
 * Determine the MIME type of a file by checking its explicit `type`, known
 * previewable media extensions, or fallback text/image extensions.
 *
 * @param {{ type?: string, name?: string } | File} file - File or attachment descriptor to inspect.
 * @returns {string} Resolved MIME type, defaulting to `"application/octet-stream"`.
 */
export function resolveMediaType(file) {
  const explicit = String(file?.type || "").trim();
  if (explicit) return explicit;

  const name = String(file?.name || "");
  const previewType = previewMediaType(name);
  if (previewType) return previewType;

  // Fall back to extension lookup when the browser omits File.type.
  const dotIndex = name.lastIndexOf(".");
  if (dotIndex > 0 && dotIndex < name.length - 1) {
    const ext = name.slice(dotIndex + 1).toLowerCase();
    if (EXTENSION_MEDIA_TYPES[ext]) return EXTENSION_MEDIA_TYPES[ext];
  }

  return "application/octet-stream";
}

/**
 * Check whether a file is a PDF document by MIME type or `.pdf` filename
 * extension.
 *
 * @param {{ type?: string, name?: string } | File} file - File or attachment descriptor to check.
 * @returns {boolean} True when the file is a PDF.
 */
export function isPdfFile(file) {
  const type = resolveMediaType(file).toLowerCase();
  if (type === "application/pdf") return true;

  return String(file?.name || "")
    .trim()
    .toLowerCase()
    .endsWith(".pdf");
}

/**
 * Check whether a file has an `image/*` MIME type.
 *
 * @param {{ type?: string, name?: string } | File} file - File or attachment descriptor to check.
 * @returns {boolean} True when the resolved MIME type starts with `"image/"`.
 */
export function isImageFile(file) {
  return resolveMediaType(file).toLowerCase().startsWith("image/");
}

/**
 * Read a browser File into a base64 `data:` URL payload suitable for sending
 * inline as a conversational context attachment to the agentic backend.
 *
 * @param {File} file - Browser File or Blob-like object to encode.
 * @returns {Promise<{ name: string, media_type: string, size: number, source: "context", data_url: string }>} Encoded context attachment payload.
 */
export async function readContextAttachment(file) {
  const mediaType = resolveMediaType(file);
  const base64 = await blobToBase64(file);

  return {
    name: file?.name || "file",
    media_type: mediaType,
    size: Number(file?.size ?? 0),
    source: "context",
    data_url: `data:${mediaType};base64,${base64}`,
  };
}

/**
 * Sanitize an uploaded filename into a URL-safe lowercase slug with an 8-char
 * unique suffix so repeated uploads never collide in the target directory.
 *
 * @param {string} filename - Original user-supplied filename or path.
 * @param {string} [suffix] - Optional deterministic suffix; defaults to 8 hex characters from `crypto.randomUUID()`.
 * @returns {string} Sanitized filename with unique suffix and preserved lowercase extension.
 */
export function sanitizeMediaFilename(filename, suffix) {
  // Strip any leading directory segments from both POSIX and Windows paths.
  const raw = String(filename || "file")
    .split(/[/\\]/)
    .pop();
  const dotIndex = raw.lastIndexOf(".");
  const hasExt = dotIndex > 0 && dotIndex < raw.length - 1;
  const rawStem = hasExt ? raw.slice(0, dotIndex) : raw;
  const rawExt = hasExt ? raw.slice(dotIndex + 1) : "";

  const stem =
    rawStem
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "file";
  const ext = rawExt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 12);
  const unique = suffix || crypto.randomUUID().slice(0, 8);

  return ext ? `${stem}-${unique}.${ext}` : `${stem}-${unique}`;
}

/**
 * Join a configured media target directory and sanitized filename into a clean
 * workspace-relative path without leading or duplicate slashes.
 *
 * @param {string | undefined} directory - Target repository directory (e.g. `"assets"`).
 * @param {string} uploadedName - Sanitized filename to place inside `directory`.
 * @returns {string} Normalized workspace-relative file path.
 */
export function buildMediaPath(directory, uploadedName) {
  const dir = String(directory ?? "").replace(/^\/+|\/+$/g, "");
  return dir ? `${dir}/${uploadedName}` : uploadedName;
}

/**
 * Encode a Blob or mock file object with `base64Content` into a raw base64
 * string without a `data:` URI prefix.
 *
 * @param {Blob & { base64Content?: string }} blob - Browser Blob/File or test fixture object.
 * @returns {Promise<string>} Raw base64-encoded content string.
 */
export async function blobToBase64(blob) {
  // Support pre-encoded test fixture objects that supply `base64Content` directly.
  if (typeof blob?.base64Content === "string") {
    return blob.base64Content.replace(/^data:[^;]+;base64,/, "");
  }

  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x4000; // 16 KiB chunks prevent call stack overflow
  let binary = "";

  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }

  return btoa(binary);
}

/**
 * Format a byte count as a human-readable megabyte string rounded to one
 * decimal place.
 *
 * @param {number} bytes - Size limit in bytes.
 * @returns {string} Formatted size string (e.g. `"10 MB"`).
 */
function formatSizeMb(bytes) {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/**
 * Validate an array of attached files against the configured maximum file count
 * and per-file byte size limit.
 *
 * @param {File[]} files - Array of files selected by the user.
 * @param {{ maxFiles: number, maxFileSize: number }} [config=getMediaUploadConfig()] - Active media upload limits.
 * @returns {void} Throws a descriptive Error if any count or size constraint is violated.
 */
export function validateMediaFiles(files, config = getMediaUploadConfig()) {
  if (!Array.isArray(files) || !files.length) return;

  if (files.length > config.maxFiles) {
    throw new Error(`Attach at most ${config.maxFiles} files at a time.`);
  }

  for (const file of files) {
    const size = Number(file?.size ?? 0);
    if (size > config.maxFileSize) {
      throw new Error(
        `"${file?.name || "File"}" exceeds the ${formatSizeMb(config.maxFileSize)} size limit.`,
      );
    }
  }
}

/**
 * Construct a Git broker `/api/git/raw` URL for streaming a committed binary
 * file directly from the target repository at a specific commit or branch ref.
 *
 * @param {Object} context - Active Git broker context with `config` and `repository`.
 * @param {string} path - Workspace-relative file path in the repository.
 * @param {string} [ref] - Commit SHA or branch reference to read from.
 * @returns {string | null} Full broker raw endpoint URL, or `null` when `baseUrl` is unavailable.
 */
function buildBrokerRawUrl(context, path, ref) {
  const baseUrl = context?.config?.baseUrl;
  if (!baseUrl) return null;

  const params = new URLSearchParams({ path });
  if (ref) params.set("ref", ref);

  const repo = context.repository?.repo || context.config?.repo;
  const provider = context.repository?.provider || context.config?.provider;
  if (repo) params.set("repo", repo);
  if (provider) params.set("provider", provider);

  return `${baseUrl}/api/git/raw?${params.toString()}`;
}

/**
 * Create a browser `blob:` object URL for instant local previewing when the
 * runtime supports `URL.createObjectURL`.
 *
 * @param {File | Blob | unknown} file - Candidate browser Blob or File instance.
 * @returns {string | null} Object URL string, or `null` outside browser Blob environments.
 */
function createLocalPreviewUrl(file) {
  if (
    typeof Blob !== "undefined" &&
    file instanceof Blob &&
    typeof URL?.createObjectURL === "function"
  ) {
    return URL.createObjectURL(file);
  }

  return null;
}

/**
 * Placeholder for uploading media files to an external object storage bucket;
 * throws a 400 `MEDIA_BUCKET_NOT_CONFIGURED` error until the bucket API is wired.
 *
 * @returns {Promise<never>} Always rejects with a 400 `MEDIA_BUCKET_NOT_CONFIGURED` Error.
 */
export async function uploadMediaToBucket(/* files, context, config */) {
  // TODO: Wire EOxHub generic bucket upload endpoint (presigned PUT / multipart POST)
  // once the bucket API contract is finalized:
  //   1. Request presigned upload URL(s) or POST multipart form data to config.bucket.endpointUrl.
  //   2. Return normalized descriptors { name, uploadedName, path, url, previewUrl, mediaType, size }.
  throw Object.assign(
    new Error(
      "Bucket media upload is not configured yet. Set mediaUpload.target to 'repo' or provide mediaUpload.customUpload.",
    ),
    { status: 400, code: "MEDIA_BUCKET_NOT_CONFIGURED" },
  );
}

/**
 * Normalize an item returned by a user-supplied `mediaUpload.customUpload`
 * callback and register its instant local preview URL.
 *
 * @param {Object} item - Raw descriptor returned by `customUpload`.
 * @param {File} [originalFile] - Original browser File corresponding to `item`.
 * @returns {Object} Normalized media descriptor matching the standard repository upload shape.
 */
function normalizeCustomDescriptor(item, originalFile) {
  const name = item?.name || originalFile?.name || "file";
  const url = item?.url || "";
  const previewUrl =
    item?.previewUrl || createLocalPreviewUrl(originalFile) || url;

  if (url && previewUrl) registerMediaPreview(url, previewUrl);

  return {
    name,
    uploadedName: item?.uploadedName || name,
    path: item?.path || name,
    url,
    previewUrl,
    brokerRawUrl: item?.brokerRawUrl || null,
    mediaType:
      item?.mediaType ||
      item?.media_type ||
      originalFile?.type ||
      "application/octet-stream",
    size: item?.size ?? originalFile?.size ?? 0,
    sha: item?.sha || null,
    commitSha: item?.commitSha || null,
  };
}

/**
 * Validate and upload attached media files to the configured target (`"repo"`,
 * `"custom"`, or `"bucket"`), registering local preview URLs for zero-delay rendering.
 *
 * @param {File[]} files - Browser File objects to validate and upload.
 * @param {Object} [options={}] - Upload context and configuration options.
 * @param {Object} [options.context] - Active Git broker context required for `"repo"` uploads.
 * @param {Object} [options.session] - Active PR session supplying `branch`, `baseBranch`, and `headSha`.
 * @param {Object} [options.config=getMediaUploadConfig()] - Resolved media-upload configuration.
 * @param {string} [options.commitMessage] - Optional custom commit message for repository uploads.
 * @returns {Promise<{ target: string, commitSha: string | null, branch: string | null, files: Array<Object> }>} Upload target, resulting commit SHA/branch, and normalized uploaded file descriptors.
 */
export async function uploadMediaFiles(
  files,
  { context, session, config = getMediaUploadConfig(), commitMessage } = {},
) {
  if (!files?.length) {
    return {
      target: config.target,
      commitSha: session?.headSha ?? null,
      branch: session?.branch ?? null,
      files: [],
    };
  }

  validateMediaFiles(files, config);

  // Delegate to the host deployment's custom upload handler when configured.
  if (
    config.target === "custom" ||
    (config.target !== "repo" && config.customUpload)
  ) {
    if (!config.customUpload) {
      throw new Error(
        "mediaUpload.customUpload function is required when mediaUpload.target is 'custom'.",
      );
    }

    const rawResults = await config.customUpload(files, {
      session,
      repository: context?.repository,
      user: context?.user,
    });
    const normalized = (Array.isArray(rawResults) ? rawResults : []).map(
      (item, index) => normalizeCustomDescriptor(item, files[index]),
    );

    return {
      target: "custom",
      commitSha: session?.headSha ?? null,
      branch: session?.branch ?? null,
      files: normalized,
    };
  }

  if (config.target === "bucket") {
    return uploadMediaToBucket(files, context, config);
  }

  if (!context?.request) {
    throw new Error("Connect to the Git broker before uploading files.");
  }
  if (!session?.branch) {
    throw new Error("A session branch is required before uploading files.");
  }

  // Sanitize filenames, encode binary payloads as base64, and create local blob preview URLs in parallel.
  const prepared = await Promise.all(
    files.map(async (file) => {
      const uploadedName = sanitizeMediaFilename(file.name);
      const path = buildMediaPath(config.path, uploadedName);
      const mediaType = file.type || "application/octet-stream";
      const contentBase64 = await blobToBase64(file);
      const previewUrl = createLocalPreviewUrl(file);
      return {
        originalName: file.name || uploadedName,
        uploadedName,
        path,
        mediaType,
        size: Number(file.size ?? 0),
        contentBase64,
        previewUrl,
      };
    }),
  );

  // Commit all prepared media files in a single broker `/upload` transaction on the session branch.
  const result = await context.request("/upload", {
    method: "POST",
    branch: session.branch,
    body: {
      target_branch: session.branch,
      base_branch: session.baseBranch || context.repository?.default_branch,
      commit_message:
        commitMessage ||
        `chore(assets): upload ${prepared.length} media ${prepared.length === 1 ? "file" : "files"}`,
      url_template: config.urlTemplate ?? null,
      author: brokerAuthor(context),
      files: prepared.map((item) => ({
        path: item.path,
        content_base64: item.contentBase64,
        content_type: item.mediaType,
      })),
    },
  });

  const repo = result.repo || context.repository?.repo;
  const commitSha = result.commit_sha || session.headSha || "";

  // Map each committed file to its canonical remote URL and register its local/broker preview URL.
  const uploadedFiles = prepared.map((item, index) => {
    const remote =
      result.files?.find((entry) => entry.path === item.path) ||
      result.files?.[index] ||
      {};
    const path = remote.path || item.path;
    const url =
      remote.url ||
      remote.raw_url ||
      (repo && commitSha
        ? `https://raw.githubusercontent.com/${repo}/${commitSha}/${path}`
        : "");
    const brokerRawUrl = buildBrokerRawUrl(context, path, commitSha);
    const previewUrl = item.previewUrl || brokerRawUrl;

    registerMediaPreview(url, previewUrl || brokerRawUrl);

    return {
      name: item.originalName,
      uploadedName: remote.name || item.uploadedName,
      path,
      url,
      previewUrl,
      brokerRawUrl,
      mediaType: remote.content_type || item.mediaType,
      size: remote.size ?? item.size,
      sha: remote.sha || null,
      commitSha: commitSha || null,
    };
  });

  return {
    target: "repo",
    commitSha: commitSha || null,
    branch: result.branch || session.branch,
    files: uploadedFiles,
  };
}
