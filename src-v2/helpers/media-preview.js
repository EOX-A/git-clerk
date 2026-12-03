// Only these repository formats get a built-in visual preview.
const mediaTypes = new Map(
  Object.entries({
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    mp4: "video/mp4",
    webm: "video/webm",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    m4a: "audio/mp4",
    ogg: "audio/ogg",
  }),
);

/**
 * Resolve the built-in preview MIME type for a repository file path based on
 * its terminal filename extension.
 *
 * @param {string} path - Repository-relative file path to inspect.
 * @returns {string | undefined} Matching MIME type when supported by the default media preview, or undefined.
 */
export function previewMediaType(path) {
  // Match only the final extension segment after a dot so directory dots are ignored.
  const extension = /\.([^./]+)$/.exec(path)?.[1].toLowerCase();
  return mediaTypes.get(extension);
}
