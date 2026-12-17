import { brokerBranchPrefix } from "../api/git-broker.js";
import { SESSION_STATUS, sessionTag } from "./session-status.js";

export const DEFAULT_SESSION_SORT = "pr";

export const SESSION_SORT_OPTIONS = [
  { value: "recent", label: "Recent activity" },
  { value: "pr", label: "Session number" },
  { value: "title", label: "Title" },
  { value: "status", label: "Status" },
];

export const SESSION_GROUP_OPTIONS = [
  { value: "none", label: "None" },
  { value: "org", label: "Organization" },
  { value: "repo", label: "Repository" },
];

/**
 * Check whether a session belongs to the active user by matching either the
 * broker's `session/<user_slug>/` branch prefix or normalized author/creator/owner fields.
 *
 * @param {Object | null | undefined} session - Normalized PR session row from the store.
 * @param {{ username?: string } | null | undefined} user - Active user profile resolved from Luigi or environment config.
 * @returns {boolean} True when the session was created or owned by the given user.
 */
export function isMySession(session, user) {
  const username =
    typeof user?.username === "string"
      ? user.username.trim().toLowerCase()
      : "";
  if (!username) return false;

  // Match broker-created branches (`session/<user_slug>/<session_slug>`) even when a shared bot account opened the PR.
  const prefix = brokerBranchPrefix(user);
  if (
    prefix &&
    session?.branch?.startsWith(prefix) &&
    session.branch.length > prefix.length
  ) {
    return true;
  }

  // Fall back to comparing normalized author, creator, and headOwner identities case-insensitively.
  const author =
    typeof session?.author === "string"
      ? session.author
      : session?.author?.username || session?.author?.login;
  const creator =
    typeof session?.creator === "string"
      ? session.creator
      : session?.creator?.username || session?.creator?.login;

  return [author, creator, session?.headOwner].some(
    (candidate) =>
      typeof candidate === "string" &&
      candidate.trim().toLowerCase() === username,
  );
}

/**
 * Filter and sort a list of sessions by status tags, ownership scope, and the
 * selected sort key without mutating the source array.
 *
 * @param {Array<Object>} sessions - Source array of normalized session rows.
 * @param {Array<string>} statuses - Active status keys to include (empty array includes all statuses).
 * @param {"recent" | "pr" | "title" | "status"} sort - Selected sort criterion key.
 * @param {{ onlyMine?: boolean, user?: Object | null }} [options={}] - Optional ownership filter state and active user profile.
 * @returns {Array<Object>} Newly allocated, filtered, and sorted array of sessions.
 */
export function filterSessions(
  sessions,
  statuses,
  sort,
  { onlyMine = false, user = null } = {},
) {
  const ranks = Object.keys(SESSION_STATUS);
  const recent = (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

  // Break ties in number, title, and status orderings by most recent update timestamp.
  const compare = {
    recent,
    pr: (a, b) => b.number - a.number || recent(a, b),
    title: (a, b) => a.title.localeCompare(b.title) || recent(a, b),
    status: (a, b) =>
      ranks.indexOf(sessionTag(a)) - ranks.indexOf(sessionTag(b)) ||
      recent(a, b),
  };

  return sessions
    .filter(
      (session) =>
        (!statuses.length || statuses.includes(sessionTag(session))) &&
        (!onlyMine || isMySession(session, user)),
    )
    .sort(compare[sort]);
}

/**
 * Partition an already-filtered session list into display groups keyed by
 * organization or repository, sorted alphabetically by group title.
 *
 * @param {Array<Object>} sessions - Filtered and sorted sessions to group.
 * @param {"none" | "org" | "repo"} group - Selected grouping mode.
 * @returns {Array<{ id: string, title?: string, label: string, sessions: Array<Object> }>} Ordered group descriptors for sidebar rendering.
 */
export function groupSessions(sessions, group) {
  if (!sessions.length) return [];
  if (group === "none") return [{ id: "none", label: "", sessions }];

  const groups = new Map();
  for (const session of sessions) {
    const key =
      group === "org" ? session.owner : `${session.owner}/${session.repo}`;
    if (!groups.has(key)) {
      groups.set(key, {
        id: `${group}:${key}`,
        title: key,
        label: group === "org" ? session.owner : session.repo,
        sessions: [],
      });
    }
    groups.get(key).sessions.push(session);
  }

  return [...groups.values()].sort((a, b) => a.title.localeCompare(b.title));
}

/**
 * Build a compact `·`-separated summary string describing the active status,
 * non-default sort, and grouping filters for the sidebar filter bar.
 *
 * @param {Array<string>} statuses - Active status filter keys.
 * @param {string} sort - Active sort key.
 * @param {string} group - Active grouping key.
 * @returns {string} Human-readable summary of active non-default filter selections, or an empty string.
 */
export function sessionFilterSummary(statuses, sort, group) {
  const parts = [];

  // Preserve canonical SESSION_STATUS order when listing active status labels.
  if (statuses.length) {
    parts.push(
      Object.keys(SESSION_STATUS)
        .filter((status) => statuses.includes(status))
        .map((status) => SESSION_STATUS[status].label)
        .join(", "),
    );
  }

  if (sort !== DEFAULT_SESSION_SORT)
    parts.push(
      `By ${SESSION_SORT_OPTIONS.find((option) => option.value === sort).label.toLowerCase()}`,
    );

  if (group !== "none")
    parts.push(
      `Grouped by ${SESSION_GROUP_OPTIONS.find((option) => option.value === group).label.toLowerCase()}`,
    );

  return parts.join(" · ");
}
