/**
 * Map a session's normalized broker review decision and CI check state to a
 * badge descriptor with label, icon, and status color token.
 *
 * @param {{ reviewDecision?: string, checks?: string }} session - Session metadata containing normalized CI and review fields.
 * @returns {{ label: string, icon: string, color: string } | null} Presentation descriptor for the highest-priority review/check state, or null when no badge applies.
 */
export function sessionChecks(session) {
  // Prioritize requested review changes over CI check status so actionable reviewer feedback stays visible.
  if (session.reviewDecision === "CHANGES_REQUESTED")
    return { label: "Changes requested", icon: "alert", color: "text-closed" };

  if (["PENDING", "EXPECTED"].includes(session.checks))
    return { label: "Checks running", icon: "clock", color: "text-warn" };

  if (["FAILURE", "ERROR"].includes(session.checks))
    return { label: "Checks failed", icon: "alert", color: "text-closed" };

  if (session.checks === "SUCCESS")
    return { label: "Checks passed", icon: "check-circle", color: "text-open" };

  return null;
}

/**
 * Determine whether a draft session satisfies all permission, file-change, CI,
 * and review preconditions required to mark the PR ready for review.
 *
 * @param {{ canManage?: boolean, status?: string, changedFiles?: number, checks?: string, reviewDecision?: string }} session - Session metadata to evaluate.
 * @returns {boolean} True when the current user can submit the draft session for review.
 */
export function canSubmitSession(session) {
  // Allow submission only for manageable drafts with at least one changed file, no failing/pending checks, and no requested changes.
  return (
    session.canManage &&
    session.status === "draft" &&
    session.changedFiles > 0 &&
    (!session.checks || session.checks === "SUCCESS") &&
    session.reviewDecision !== "CHANGES_REQUESTED"
  );
}
