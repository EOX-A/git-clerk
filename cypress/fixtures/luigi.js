/** Simulate a host context update without asking the client to change routes. */
export function hostMessage(user, darkMode, phase) {
  return {
    msg: phase === "init" ? "luigi.init" : "luigi.navigate",
    context: { user, darkMode },
    internal: { thirdPartyCookieCheck: { disabled: true } },
    withoutSync: true,
  };
}
