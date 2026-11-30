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

export function previewMediaType(path) {
  const extension = /\.([^./]+)$/.exec(path)?.[1].toLowerCase();
  return mediaTypes.get(extension);
}
