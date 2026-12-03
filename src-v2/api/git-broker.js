/**
 * Normalize a configuration or profile value to a trimmed string.
 *
 * @param {unknown} value - Raw setting value to normalize.
 * @returns {string} Trimmed string, or an empty string when not a string.
 */
const setting = (value) => (typeof value === "string" ? value.trim() : "");

/**
 * Resolve a normalized broker user identity by preferring primary profile fields
 * over fallback values and checking common provider username keys.
 *
 * @param {Object} [profile] - Primary user profile source (e.g., Luigi context or env).
 * @param {Object} [fallback={}] - Secondary fallback profile fields.
 * @returns {{ name: string, email: string, username: string, gitUser: string }} Normalized user identity fields.
 */
export function resolveBrokerUser(profile, fallback = {}) {
  return {
    name: setting(profile?.name) || setting(fallback.name),
    email: setting(profile?.email) || setting(fallback.email),
    username: setting(profile?.username) || setting(fallback.username),
    // Check provider-specific username aliases across both primary and fallback profiles.
    gitUser:
      setting(profile?.gitUser) ||
      setting(profile?.git_username) ||
      setting(profile?.github_username) ||
      setting(profile?.login) ||
      setting(fallback.gitUser) ||
      setting(fallback.git_username) ||
      setting(fallback.github_username) ||
      setting(fallback.login),
  };
}

/**
 * Build the Git broker runtime configuration from `globalThis.gitClerkConfig`
 * and Vite `GITCLERK_` environment variables.
 *
 * @param {Object} [root=globalThis] - Global root object holding `gitClerkConfig`.
 * @param {Object} [env=import.meta.env] - Vite environment variables object.
 * @returns {{ baseUrl: string, provider: string | undefined, repo: string | undefined, user: { name: string, email: string, username: string, gitUser: string } }} Resolved broker configuration and initial user profile.
 */
export function gitBrokerConfig(root = globalThis, env = import.meta.env) {
  const config = root.gitClerkConfig || {};

  return {
    // Strip trailing slashes so path concatenation always produces clean `/api/git/...` URLs.
    baseUrl: (config.gitBrokerUrl ?? "http://localhost:8015").replace(
      /\/+$/,
      "",
    ),
    provider: config.gitBroker?.provider,
    repo: config.gitBroker?.repo,
    user: resolveBrokerUser({
      name: env?.GITCLERK_PROFILE_NAME,
      email: env?.GITCLERK_EMAIL,
      username: env?.GITCLERK_USERNAME,
      gitUser: env?.GITCLERK_GIT_USER ?? config.gitUser,
    }),
  };
}

/**
 * Derive the user-scoped branch prefix (`session/<user_slug>/`) used to name
 * and identify owned session branches.
 *
 * @param {{ username?: string }} user - Resolved broker user identity.
 * @returns {string} Branch prefix ending with `/`, or an empty string when username is missing.
 */
export function brokerBranchPrefix(user) {
  const slug = user.username
    ?.toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug ? `session/${slug}/` : "";
}

/**
 * Validate and extract the required Git commit author fields from the active
 * broker context before executing any file or publish write.
 *
 * @param {{ user: { name?: string, email?: string, username?: string } }} context - Active Git broker context.
 * @returns {{ name: string, email: string, username: string }} Validated author object; throws a 400 `BROKER_AUTHOR_REQUIRED` Error if incomplete.
 */
export function brokerAuthor(context) {
  const { name, email, username } = context.user;

  // Reject writes early when identity variables are incomplete rather than committing anonymous metadata.
  if (!name || !email || !username)
    throw Object.assign(
      new Error(
        "Set GITCLERK_PROFILE_NAME, GITCLERK_EMAIL and GITCLERK_USERNAME before writing files.",
      ),
      { status: 400, code: "BROKER_AUTHOR_REQUIRED" },
    );

  return { name, email, username };
}

/**
 * Resolve the Git provider username for PR attribution by checking user and
 * repository metadata fields in priority order.
 *
 * @param {Object} [context] - Active Git broker context containing `user` and `repository`.
 * @returns {string} Resolved Git username or empty string.
 */
export function brokerGitUsername(context) {
  const repo = context?.repository;

  return (
    setting(context?.user?.gitUser) ||
    setting(repo?.git_user) ||
    setting(repo?.gitUser) ||
    setting(repo?.login) ||
    setting(repo?.user?.login) ||
    setting(repo?.user?.username) ||
    setting(repo?.authenticated_user?.login) ||
    setting(repo?.authenticated_user?.username) ||
    setting(context?.user?.username)
  );
}

/**
 * Format a Markdown attribution line (`*Created on behalf of ...*`) identifying
 * the user behind a broker-created or broker-submitted pull request.
 *
 * @param {Object} [context] - Active Git broker context.
 * @returns {string} Markdown attribution footer line, or an empty string if no user identity is available.
 */
export function brokerPrAttribution(context) {
  const name = setting(context?.user?.name);
  const username = brokerGitUsername(context);

  const actor =
    name && username && name !== username
      ? `${name} (${username})`
      : name || username;

  return actor ? `*Created on behalf of ${actor}*` : "";
}

/**
 * Append the user attribution footer to a pull request body if not already
 * present.
 *
 * @param {string | undefined} body - Existing PR description markdown.
 * @param {Object} [context] - Active Git broker context.
 * @returns {string} PR description with a single attribution footer.
 */
export function withPrAttribution(body, context) {
  const text = typeof body === "string" ? body.trim() : "";
  const attribution = brokerPrAttribution(context);
  if (!attribution) return text;

  // Avoid duplicating the attribution line when updating or submitting an already-attributed PR.
  if (text.includes("*Created on behalf of ")) return text;

  return text ? `${text}\n\n---\n${attribution}` : attribution;
}

/**
 * Create a JSON HTTP client bound to the configured Git broker base URL,
 * automatically injecting repository target parameters and rejecting dry-run writes.
 *
 * @param {{ baseUrl: string, provider?: string, repo?: string }} config - Resolved Git broker endpoint configuration.
 * @param {typeof fetch} [fetchImpl=globalThis.fetch] - Fetch implementation used for HTTP requests.
 * @returns {(path: string, options?: { method?: string, query?: Object, body?: Object, signal?: AbortSignal, branch?: string }) => Promise<any>} Async request helper that resolves parsed JSON or throws an Error with HTTP `status` and optional `code`.
 */
export function createGitBrokerRequest(config, fetchImpl = globalThis.fetch) {
  return async (path, { method = "GET", query, body, signal, branch } = {}) => {
    // Include optional provider/repo overrides in the query string for bodyless requests or in the JSON payload for writes.
    const target = Object.fromEntries(
      Object.entries({ provider: config.provider, repo: config.repo }).filter(
        ([, value]) => value,
      ),
    );
    const params = new URLSearchParams({
      ...(body === undefined ? target : {}),
      ...query,
    });

    const response = await fetchImpl(
      `${config.baseUrl}/api/git${path}${params.size ? `?${params}` : ""}`,
      {
        method,
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
          ...(branch ? { "X-Git-Session-Branch": branch } : {}),
        },
        signal,
        ...(body === undefined
          ? {}
          : { body: JSON.stringify({ ...target, ...body }) }),
      },
    );

    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw Object.assign(
        new Error(
          typeof data?.detail === "string"
            ? data.detail
            : `Git broker request failed (HTTP ${response.status}).`,
        ),
        { status: response.status },
      );
    }

    const result = await response.json();
    signal?.throwIfAborted();

    // Reject simulated sandbox writes so the UI never treats a dry run as a persisted commit.
    if (method !== "GET" && result.mode === "sandbox_dry_run")
      throw Object.assign(
        new Error(
          "The Git broker simulated this write. Configure provider credentials on the broker.",
        ),
        { status: 400, code: "BROKER_DRY_RUN" },
      );

    return result;
  };
}

/**
 * Initialize a Git broker session by verifying repository metadata (`/api/git/repo`)
 * and returning the shared broker context.
 *
 * @param {Object} [config=gitBrokerConfig()] - Resolved Git broker configuration.
 * @param {typeof fetch} [fetchImpl] - Optional custom fetch implementation.
 * @returns {Promise<{ config: Object, repository: Object, user: Object, request: Function }>} Verified broker context with repository metadata and request helper; throws with `BROKER_REPO_UNAVAILABLE` on 404.
 */
export async function initGitBroker(config = gitBrokerConfig(), fetchImpl) {
  const request = createGitBrokerRequest(config, fetchImpl);

  const repository = await request("/repo").catch((error) => {
    if (error.status === 404) error.code = "BROKER_REPO_UNAVAILABLE";
    throw error;
  });

  if (!repository.repo || !repository.default_branch)
    throw new Error(
      "The Git broker did not return a repository and default branch.",
    );

  return { config, repository, user: config.user, request };
}

/**
 * Publish a bundle of file writes or deletions to the Git broker (`POST /api/git/publish`),
 * handling provider-specific base branch selection and PR body attribution.
 *
 * @param {{ repository: Object, config?: Object, user: Object, request: Function }} context - Active Git broker context.
 * @param {Object} body - Publish payload containing `files`, `commit_message`, and target branch fields.
 * @param {{ branch?: string, baseBranch?: string } | null} [session] - Existing PR session when updating an open session branch.
 * @returns {Promise<Object>} Broker publish response containing the commit SHA, branch, and PR number.
 */
export function publishGitBundle(context, body, session) {
  const provider = context.repository.provider || context.config?.provider;

  // Attach user attribution only when creating a new PR or explicitly supplying a replacement PR body.
  const prBody =
    !session || body.pr_body !== undefined
      ? withPrAttribution(body.pr_body, context)
      : undefined;

  return context.request("/publish", {
    method: "POST",
    branch: session?.branch,
    body: {
      ...body,
      ...(prBody !== undefined ? { pr_body: prBody } : {}),
      // The GitHub broker builds from base_branch and looks up an existing PR on 422.
      // The other providers commit against the target branch directly.
      base_branch:
        session && (!provider || provider === "github")
          ? session.branch
          : session?.baseBranch || context.repository.default_branch,
      author: brokerAuthor(context),
    },
  });
}
