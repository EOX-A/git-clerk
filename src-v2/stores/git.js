import { defineStore } from "pinia";
import { computed, reactive, shallowRef } from "vue";
import { gitBrokerConfig, resolveBrokerUser } from "../api/git-broker.js";

export default defineStore("git-v2", () => {
  const config = gitBrokerConfig();
  const context = shallowRef(null);
  const fallbackUser = config.user;

  // The standalone sidebar account menu requires a complete profile supplied by environment variables.
  const hasEnvironmentProfile = [
    fallbackUser.name,
    fallbackUser.email,
    fallbackUser.username,
  ].every(Boolean);
  const hasLuigiProfile = shallowRef(false);
  const showAccountMenu = computed(
    () => hasEnvironmentProfile && !hasLuigiProfile.value,
  );

  // The sidebar and an already connected broker share the same profile.
  const user = reactive({ ...fallbackUser });
  config.user = user;

  /**
   * Store the connected Git broker repository and provider context returned at initialization.
   *
   * @param {Object | null} value - Broker context object containing repository metadata and permissions.
   * @returns {void}
   */
  function setContext(value) {
    context.value = value;
  }

  /**
   * Merge user profile attributes received from Luigi with the fallback
   * environment profile, mutating the shared reactive `user` object in place.
   *
   * @param {{ username?: string, email?: string, name?: string, gitUser?: string }} [profile] - Incoming Luigi user attributes.
   * @returns {void}
   */
  function setUser(profile) {
    const luigiUser = resolveBrokerUser(profile);
    hasLuigiProfile.value = Object.values(luigiUser).some(Boolean);
    Object.assign(user, resolveBrokerUser(luigiUser, fallbackUser));
  }

  return { config, context, user, showAccountMenu, setContext, setUser };
});
