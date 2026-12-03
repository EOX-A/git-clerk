export const SESSION_STATUS = {
  draft: { label: "Drafts", icon: "pr-draft", color: "text-draft" },
  open: { label: "Under review", icon: "pr-open", color: "text-open" },
  merged: { label: "Published", icon: "merge", color: "text-merged" },
  closed: { label: "Closed", icon: "pr-closed", color: "text-closed" },
};

/**
 * Return the canonical status key (`"draft" | "open" | "merged" | "closed"`)
 * used to look up presentation metadata in `SESSION_STATUS`.
 *
 * @param {{ status: string }} session - Session object containing a normalized status field.
 * @returns {string} Canonical status key for the session.
 */
export function sessionTag(session) {
  return session.status;
}
