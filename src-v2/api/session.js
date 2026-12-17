import { brokerBranchPrefix } from "./git-broker.js";

const checkStates = {
  success: "SUCCESS",
  passing: "SUCCESS",
  passed: "SUCCESS",
  failure: "FAILURE",
  failed: "FAILURE",
  error: "ERROR",
  pending: "PENDING",
  running: "PENDING",
  expected: "EXPECTED",
};

/**
 * Check whether the current user owns a session branch based on their
 * `session/<user_slug>/` branch prefix.
 *
 * @param {{ user: { username?: string } }} context - Active Git broker context.
 * @param {string | undefined} branch - Head branch name of the pull request.
 * @returns {boolean} True when the user has a valid prefix and `branch` starts with it.
 */
export function ownsBranch(context, branch) {
  const prefix = brokerBranchPrefix(context.user);
  return Boolean(
    prefix && branch?.startsWith(prefix) && branch.length > prefix.length,
  );
}

/**
 * Normalize a raw pull request payload from the Git broker into a Git Clerk v2
 * session model with reactive permission getters and normalized CI/review states.
 *
 * @param {Object} context - Active Git broker context containing `repository` and `user`.
 * @param {Object} data - Raw pull request object returned by `/api/git/pulls`.
 * @returns {Object} Normalized session object used across the sidebar, topbar, chat, and file workspace.
 */
export function mapSession(context, data) {
  const number = data.number ?? data.pr_number;
  const branch = data.head_branch;
  const open = data.state === "open" || data.state === "opened";
  const repoPath = data.repo || context.repository.repo;
  const repo = repoPath.split("/").at(-1);
  const owner = repoPath.slice(0, -(repo.length + 1));

  // Extract the creator slug from `session/<user_slug>/<session_slug>` branches and guard against base/default branches.
  const branchUsername = /^session\/([^/]+)\/.+/.exec(branch ?? "")?.[1];
  const sessionBranch =
    Boolean(branchUsername) &&
    branch !== context.repository.default_branch &&
    branch !== data.base_branch;

  const status =
    data.merged || data.state === "merged"
      ? "merged"
      : open
        ? data.draft
          ? "draft"
          : "open"
        : "closed";

  return {
    id: number,
    number,
    title: data.title,
    url: data.html_url || data.pr_url,
    updatedAt: data.updated_at,
    author: data.author,
    creatorUsername:
      branchUsername ||
      (typeof data.author === "string"
        ? data.author
        : data.author?.username || data.author?.login),
    status,
    prState: data.provider_state ?? data.state,
    branch,
    baseBranch: data.base_branch,
    headSha: data.head_sha,
    baseSha: data.base_sha,
    owner,
    repo,
    headOwner: owner,
    headRepo: repo,
    provider: data.provider || context.repository.provider,
    repositoryUrl: context.repository.html_url,
    // Luigi can supply the user after the session has already loaded.
    // Branch ownership gates session management (rename, submit, close/reopen) and deletion.
    get canManage() {
      return (
        status !== "merged" && sessionBranch && ownsBranch(context, branch)
      );
    },
    // Any open, unmerged `session/*` branch allows collaborative file and AI edits when the repository is push-capable.
    canEdit:
      open &&
      !data.merged &&
      sessionBranch &&
      context.repository.permissions?.push !== false,
    get canDelete() {
      return (
        open && !data.merged && sessionBranch && ownsBranch(context, branch)
      );
    },
    body: data.body,
    changedFiles: data.changed_files,
    checks: checkStates[data.ci_status?.toLowerCase()],
    reviewDecision: data.review_status?.toUpperCase(),
  };
}

/**
 * Fetch a 100-item page of pull request sessions from the Git broker (`GET /api/git/pulls`)
 * across all states (`open`, `closed`, `merged`).
 *
 * @param {Object} context - Active Git broker context.
 * @param {number | null} [after=null] - 1-based page number cursor; defaults to page 1 when `null`.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<{ data: Array<Object>, pageInfo: { hasNextPage: boolean, endCursor: number | null } }>} Mapped sessions and cursor pagination metadata.
 */
export async function sessionsList(context, after = null, signal) {
  const page = after ?? 1;
  const perPage = 100;

  const result = await context.request("/pulls", {
    query: { state: "all", page, per_page: perPage },
    signal,
  });
  signal?.throwIfAborted();

  const data = result.pull_requests.map((pr) => mapSession(context, pr));
  const hasNextPage = data.length === perPage;

  return {
    data,
    pageInfo: { hasNextPage, endCursor: hasNextPage ? page + 1 : null },
  };
}

/**
 * Fetch full details for a single pull request session (`GET /api/git/pulls/:number`)
 * and mark the resulting session with `hasDetails: true`.
 *
 * @param {Object} context - Active Git broker context.
 * @param {number | string} number - Pull request number to load.
 * @param {AbortSignal} [signal] - Optional abort signal to cancel the request.
 * @returns {Promise<Object>} Normalized session object with `hasDetails: true`.
 */
export async function sessionDetails(context, number, signal) {
  const data = await context.request(`/pulls/${number}`, { signal });
  signal?.throwIfAborted();

  const session = mapSession(context, data);
  session.hasDetails = true;

  return session;
}

/**
 * Walk pages of pull requests until a session matching `branch` is found, then
 * load its full details; used to reconcile uncertain PR creations after a dropped response.
 *
 * @param {Object} context - Active Git broker context.
 * @param {string} branch - Exact session head branch name to locate.
 * @returns {Promise<Object | null>} Full session details when found, or `null` if no PR exists for `branch`.
 */
export async function findSessionBranch(context, branch) {
  let cursor = null;

  do {
    const result = await sessionsList(context, cursor);
    const match = result.data.find((session) => session.branch === branch);
    if (match) return sessionDetails(context, match.number);
    cursor = result.pageInfo.endCursor;
  } while (cursor);

  return null;
}
