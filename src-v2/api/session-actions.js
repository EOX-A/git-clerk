import { sessionDetails } from "./session.js";
import { withPrAttribution } from "./git-broker.js";
import { canSubmitSession } from "../helpers/session-checks.js";

/**
 * Execute a session management mutation (`rename`, `review`, `delete`, `close`,
 * or `reopen`) against the Git broker after verifying fresh session permissions.
 *
 * @param {Object} context - Active Git broker context containing `request`, `user`, and `repository`.
 * @param {number | string} number - Pull request number to update.
 * @param {"rename" | "review" | "delete" | "close" | "reopen"} action - Action identifier mapped to the corresponding broker route.
 * @param {string | { title?: string, message?: string, body?: string }} [value=""] - Optional title or review body payload.
 * @returns {Promise<void>} Resolves when the broker mutation completes; throws an Error on validation, permission, or HTTP failures.
 */
export async function updateSession(context, number, action, value = "") {
  // Always load fresh PR details so branch ownership and CI/review gates reflect the latest state.
  const session = await sessionDetails(context, number);
  const path = `/pulls/${number}`;
  if (!session.canManage) throw new Error("Session cannot be changed.");

  if (action === "rename") {
    const title = typeof value === "string" ? value : (value?.title ?? "");
    if (!title.trim() || title.trim().length > 256)
      throw new Error("Invalid session title.");

    await context.request(`${path}/rename`, {
      method: "PATCH",
      body: { title: title.trim() },
    });
  } else if (action === "review") {
    if (!canSubmitSession(session))
      throw new Error("Session is not ready for review.");

    const rawMessage =
      typeof value === "string" ? value : (value?.message ?? value?.body ?? "");
    const message = rawMessage.trim();

    // Supply a default Markdown review summary only when the PR currently has no description body.
    const fallbackBody = !session.body?.trim()
      ? [
          "## Summary",
          "",
          `Session **${session.title}** submitted for review in Git Clerk.`,
          "",
          "## Notes",
          "",
          "- Review the proposed changes before merging.",
        ].join("\n")
      : undefined;
    const rawBody = message || fallbackBody;
    const body = rawBody ? withPrAttribution(rawBody, context) : undefined;

    if (body) {
      try {
        // Attempt a direct PR body PATCH first; ignore 404/405/501 when the broker only accepts body via `/submit`.
        await context.request(path, {
          method: "PATCH",
          body: { body },
        });
      } catch (cause) {
        if (![404, 405, 501].includes(cause?.status)) throw cause;
      }
    }

    // Mark the draft PR ready for review (without merging).
    await context.request(`${path}/submit`, {
      method: "POST",
      body: body ? { body } : {},
    });
  } else if (action === "delete") {
    // Deletion requires both branch ownership and an open, unmerged session state.
    if (!session.canDelete)
      throw new Error("Session branch cannot be deleted.");

    await context.request(path, {
      method: "DELETE",
      query: { delete_branch: true },
    });
  } else if (action === "close" || action === "reopen") {
    // Map close and reopen actions to the broker's `/pulls/:number/state` route.
    await context.request(`${path}/state`, {
      method: "PATCH",
      body: { state: action === "close" ? "closed" : "open" },
    });
  } else throw new Error("Unknown session action.");
}
