import {
  collectAttachments,
  enforceLimits,
  inlineContext,
  explicitUpload,
  mixedContext,
  starterUpload,
  batchUpload,
  previewUpload,
  readOnlyUpload,
  missingBranch,
  failUpload,
  customUpload,
  missingUploader,
  bucketUpload,
} from "./cases/media-upload/index.js";
describe("Media uploads", () => {
  describe("Attachments and context", () => {
    it("keeps picker, dropped and pasted files in order and removes only the selected chip", () =>
      collectAttachments());
    it("preserves the prompt and attachments after count and per-file size errors", () =>
      enforceLimits());
    it("sends image and PDF bytes inline for summarisation without uploading assets", () =>
      inlineContext());
    it("commits a PDF requested explicitly as an upload", () =>
      explicitUpload());
    it("embeds the image and keeps a context PDF first in the request", () =>
      mixedContext());
  });
  describe("Repository and preview uploads", () => {
    it("creates a single starter branch before uploading and publishing to it", () =>
      starterUpload());
    it("commits duplicate filenames together under distinct sanitised paths and links", () =>
      batchUpload());
    it("returns a permanent URL and a decodable local fallback to the narrative frame", () =>
      previewUpload());
    it("refuses file messages from a read-only preview", () =>
      readOnlyUpload());
    it("blocks uploads if the starter cannot obtain a branch", () =>
      missingBranch());
    it("stops before generation if an asset write fails", () => failUpload());
    it("uses the configured custom uploader and forwards the returned URL", () =>
      customUpload());
    it("explains a missing custom uploader", () => missingUploader());
    it("reports the unconfigured bucket directly to the uploading preview", () =>
      bucketUpload());
  });
});
