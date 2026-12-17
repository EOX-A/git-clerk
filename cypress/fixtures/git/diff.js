import { session } from "./changes.js";

export const modifiedDiff = {
  patch: "@@ -1 +1,3 @@\n-Old survey\n+Survey\n+Station A\n+Station B",
};
export const deletedDiff = {
  patch: "@@ -1,2 +0,0 @@\n-Tide log\n-High tide",
};
export const emptyDiff = { patch: "" };
export const missingPatch = {};
export const unavailableDiff = { patch: null };

export const gitlab = {
  ...session,
  provider: "gitlab",
  html_url: `https://gitlab.example.test/example/catalog/-/merge_requests/${session.number}`,
};
export const forgejo = {
  ...session,
  provider: "forgejo",
  html_url: `https://forgejo.example.test/example/catalog/pulls/${session.number}`,
};
