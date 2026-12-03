import { createRouter, createWebHistory } from "vue-router";
import SessionView from "@/views/SessionView.vue";

/**
 * Normalize a configured or Vite base path string, stripping relative `"./"`
 * placeholders and surrounding whitespace so router history receives a valid base.
 *
 * @param {unknown} value - Candidate base path string from runtime config or Vite env.
 * @returns {string} Trimmed base path, or `""` when empty or relative `"./"`.
 */
const normalizeBasePath = (value) => {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return trimmed && trimmed !== "./" ? trimmed : "";
};

/**
 * Resolve the router history base URL from `gitClerkConfig.basePath`, falling
 * back to Vite's `BASE_URL` environment variable and finally `"/"`.
 *
 * @param {string} [configBasePath=globalThis.gitClerkConfig?.basePath] - Runtime config base path override.
 * @param {string} [envBaseUrl=import.meta.env?.BASE_URL] - Build-time Vite base URL.
 * @returns {string} Resolved base path for `createWebHistory`.
 */
export const resolveBasePath = (
  configBasePath = globalThis.gitClerkConfig?.basePath,
  envBaseUrl = import.meta.env?.BASE_URL,
) => normalizeBasePath(configBasePath) || normalizeBasePath(envBaseUrl) || "/";

// Both root new-session and numeric PR routes share SessionView so workspace state transitions in place.
const router = createRouter({
  history: createWebHistory(resolveBasePath()),
  routes: [
    {
      path: "/",
      name: "new-session",
      component: SessionView,
    },
    {
      path: "/:sessionNumber(\\d+)",
      name: "session",
      component: SessionView,
    },
    {
      path: "/:pathMatch(.*)*",
      redirect: "/",
    },
  ],
});

export default router;
