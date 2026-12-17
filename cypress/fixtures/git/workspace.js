import { session } from "./changes.js";
import { gitlab, forgejo } from "./diff.js";
import repository from "./repository.json";

export const alice = {
  preferred_username: "alice",
  name: "Alice",
  email: "alice@example.test",
};
export const bob = {
  preferred_username: "bob",
  name: "Robert",
  email: "bob@example.test",
  github_username: "bob-git",
};
export const providers = [
  { pr: session, repo: repository, fileRoute: "blob", diffRoute: "files" },
  {
    pr: gitlab,
    repo: {
      ...repository,
      provider: "gitlab",
      html_url: "https://gitlab.example.test/example/catalog",
    },
    fileRoute: "-/blob",
    diffRoute: "diffs",
  },
  {
    pr: forgejo,
    repo: {
      ...repository,
      provider: "forgejo",
      html_url: "https://forgejo.example.test/example/catalog",
    },
    fileRoute: "src/commit",
    diffRoute: "files",
  },
];
