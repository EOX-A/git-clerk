import media from "./media.json";
export const photo = {
  ...media.image,
  name: "North Coast!.PNG",
  type: "image/png",
};
export const pdf = {
  ...media.pdf,
  name: "observations.pdf",
  type: "application/pdf",
};
export const assetRoot = "https://assets.example.invalid/";
export const customUrl = assetRoot + "host-image.png";

/** Return a permanent asset URL for each path in one upload commit. */
export function uploadReceipt(files) {
  return {
    commit_sha: "asset-revision",
    files: files.map(({ path }) => ({ path, url: assetRoot + path })),
  };
}
