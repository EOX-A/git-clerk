import slugify from "slugify";
import { brokerBranchPrefix, withPrAttribution } from "./git-broker.js";
import { findSessionBranch, sessionDetails } from "./session.js";

/**
 * Generate a unique `session/<user_slug>/<title_slug>-<uuid8>` branch name for
 * a new draft pull request session.
 *
 * @param {{ user: { username?: string } }} context - Active Git broker context.
 * @param {string} title - Session title or branch title seed to slugify.
 * @returns {string} Unique user-scoped session branch name; throws if `GITCLERK_USERNAME` is unset.
 */
function newSessionBranch(context, title) {
  const prefix = brokerBranchPrefix(context.user);
  if (!prefix)
    throw new Error("Set GITCLERK_USERNAME to create a session branch.");

  const slug =
    slugify(title, { lower: true, strict: true }).slice(0, 100) || "draft";

  return `${prefix}${slug}-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * Create a new draft pull request session from a user-supplied session name and
 * optional initial file map.
 *
 * @param {Object} context - Active Git broker context.
 * @param {string} name - Human-readable session name.
 * @param {Object} [attempt] - Mutable retry tracker preserving branch/PR state across retries.
 * @param {(message: string) => void} [onProgress] - Callback receiving human-readable progress updates.
 * @param {Record<string, string>} [initialFiles] - Optional map of initial file paths to string contents.
 * @returns {Promise<Object>} Newly created and loaded session details object.
 */
export function createSession(
  context,
  name,
  attempt,
  onProgress,
  initialFiles,
) {
  return createDraftSession(
    context,
    { title: name, initialFiles },
    attempt,
    onProgress,
  );
}

/**
 * Open a new draft pull request on a unique `session/<user_slug>/<session_slug>`
 * branch through the Git broker, reconciling lost responses on retry to prevent
 * duplicate PR creation.
 *
 * @param {Object} context - Active Git broker context containing `request`, `user`, and `repository`.
 * @param {{ title: string, body?: string, branchTitle?: string, initialFiles?: Record<string, string> }} options - Draft PR title, optional body, branch slug seed, and initial files.
 * @param {Object} [attempt={}] - Mutable attempt state tracking `branch`, `number`, `title`, and `uncertain` across retries.
 * @param {(message: string) => void} [onProgress=() => {}] - Callback invoked with status messages during creation or reconciliation.
 * @returns {Promise<Object>} Verified session details object loaded from `/pulls/:number`.
 */
export async function createDraftSession(
  context,
  { title: name, body, branchTitle, initialFiles },
  attempt = {},
  onProgress = () => {},
) {
  const title = name.trim();
  if (!title || title.length > 256)
    throw new Error("Enter a session name between 1 and 256 characters.");

  // Prevent changing the session name mid-retry while an earlier branch/PR attempt is still pending reconciliation.
  if (attempt.title && attempt.title !== title)
    throw new Error(
      "Retry with the same session name to finish creating this session.",
    );

  // If the PR was already created in a prior attempt, simply fetch and return its details.
  if (attempt.number) return sessionDetails(context, attempt.number);

  // When a previous POST failed with a network drop or 5xx, search existing PRs for the attempt branch before re-posting.
  if (attempt.uncertain) {
    onProgress("Checking whether the session was created…");
    const session = await findSessionBranch(context, attempt.branch);
    if (!session)
      throw new Error(
        "The broker has not confirmed creation. Check the repository before starting another session.",
      );
    return session;
  }

  // Reuse the same generated branch name across retries so we never allocate orphan branches.
  attempt.branch ||= newSessionBranch(context, branchTitle ?? title);
  const rawPrBody =
    body?.trim() ||
    [
      "## Summary",
      "",
      `Session **${title}** created in Git Clerk.`,
      ...(initialFiles && Object.keys(initialFiles).length
        ? [
            "",
            "### Initial files",
            "",
            ...Object.keys(initialFiles).map((path) => `- \`${path}\``),
          ]
        : []),
      "",
      "## Notes",
      "",
      "- Review the proposed changes before merging.",
    ].join("\n");
  const prBody = withPrAttribution(rawPrBody, context);

  onProgress("Creating the session through the Git broker…");
  try {
    const result = await context.request("/pulls", {
      method: "POST",
      body: {
        title,
        head_branch: attempt.branch,
        base_branch: context.repository.default_branch,
        draft: true,
        ...(initialFiles ? { initial_files: initialFiles } : {}),
        ...(prBody ? { body: prBody } : {}),
      },
    });
    const number = result.number ?? result.pr_number;
    if (!Number.isInteger(number) || number < 1)
      throw new Error("The broker did not return a session number.");
    attempt.number = number;
  } catch (error) {
    // Mark network errors and 5xx broker responses as uncertain so the next retry reconciles via findSessionBranch.
    if (!error.status || error.status >= 500) {
      attempt.title = title;
      attempt.uncertain = true;
    }
    throw error;
  }

  attempt.title = title;
  return sessionDetails(context, attempt.number);
}
