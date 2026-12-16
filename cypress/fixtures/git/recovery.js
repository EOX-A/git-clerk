import { plain, editorBlob } from "./editor.js";
import published from "./published.json";

export const local = { path: plain.path, text: plain.text + "!" };
export const remote = { path: plain.path, text: "Station B\nHigh tide" };
export const remoteHead = "revision-45-remote";
export const remoteBlob = editorBlob(remote, "remote-blob");

export const manualCommit = {
  commit_sha: "revision-46-manual",
  files_committed: [
    { path: published.files_committed[0].path, sha: "manual-blob" },
  ],
};
