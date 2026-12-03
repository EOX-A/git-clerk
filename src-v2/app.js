import { createApp, shallowRef } from "vue";
import App from "./App.vue";
import router from "@/router";
import { createPinia } from "pinia";
import LuigiClient from "@luigi-project/client";
import useGitStore from "@/stores/git.js";

const app = createApp(App);
const pinia = createPinia();

app.use(pinia);

const gitStore = useGitStore(pinia);
const luigiDarkMode = shallowRef(null);
app.provide("luigi-dark-mode", luigiDarkMode);

/**
 * Synchronize the user profile and dark-mode appearance setting from the
 * enclosing Luigi host context into the Git store and app theme injection.
 *
 * @param {Object} [context] - Luigi initialization or context-update payload.
 * @returns {void}
 */
const updateLuigiContext = (context) => {
  const user = context?.user;
  gitStore.setUser({
    username: user?.preferred_username,
    email: user?.email,
    name: user?.name,
    gitUser:
      user?.gitUser ??
      user?.git_username ??
      user?.github_username ??
      user?.login,
  });

  // Fall back to "auto" when the Luigi darkMode feature toggle is active without an explicit context mode.
  luigiDarkMode.value =
    context?.darkMode ??
    (LuigiClient.getActiveFeatureToggles().includes("darkMode")
      ? "auto"
      : null);
};

// Resolve immediately in a top-level window, or wait up to 1 second for Luigi handshake when embedded in an iframe.
export const luigiReady = new Promise((resolve) => {
  // Standalone pages can mount immediately. An iframe may be waiting for its host.
  const fallback =
    window.parent === window ? undefined : window.setTimeout(resolve, 1000);

  LuigiClient.addInitListener((context) => {
    updateLuigiContext(context);
    window.clearTimeout(fallback);
    resolve();
  });

  if (fallback === undefined) resolve();
});

LuigiClient.addContextUpdateListener(updateLuigiContext);

app.use(router);

export default app;
