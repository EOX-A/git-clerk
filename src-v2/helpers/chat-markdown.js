// Replies are untrusted text: allow web links, but no remote images or active HTML.
export const chatMarkdownSecurity = {
  allowedProtocols: ["https", "http", "mailto"],
  allowedLinkPrefixes: ["*"],
  allowedImagePrefixes: [],
  allowDataImages: false,
};
export const chatMarkdownParser = {
  registerDefaultPlugins: false,
};

/**
 * Validate and normalize a pull/merge request URL before rendering it as an
 * external link in chat, checking protocol, credentials, origin, and provider route path.
 *
 * @param {{ url?: string, repositoryUrl?: string, provider?: string, number?: number | string }} pr - Pull request descriptor from a published chat turn.
 * @returns {string | null} Verified PR URL string, or `null` if invalid or mismatched.
 */
export function chatPullRequestUrl(pr) {
  try {
    const url = new URL(pr.url);
    const repository = pr.repositoryUrl ? new URL(pr.repositoryUrl) : null;
    // Match the provider's canonical PR/MR path segment.
    const route =
      { gitlab: "/-/merge_requests/", forgejo: "/pulls/" }[pr.provider] ||
      "/pull/";

    // Require HTTP(S) without embedded credentials and verify the URL matches the repository origin or github.com.
    return ["https:", "http:"].includes(url.protocol) &&
      (repository
        ? url.origin === repository.origin &&
          url.pathname ===
            `${repository.pathname.replace(/\/$/, "")}${route}${pr.number}`
        : url.protocol === "https:" && url.hostname === "github.com") &&
      !url.username &&
      !url.password &&
      url.pathname.endsWith(`${route}${pr.number}`)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
