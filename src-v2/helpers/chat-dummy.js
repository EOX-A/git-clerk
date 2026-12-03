/**
 * Return the initial introductory assistant message for the legacy console-only
 * chat test harness.
 *
 * @returns {Array<{ id: string, role: string, text: string }>} Single-item starter message array.
 */
// Introductory UI message; API test responses are logged only in the console.
export const getDummyMessages = () => [
  {
    id: "demo-intro",
    role: "assistant",
    text: "Send a message to test the chat API. The response appears only in the browser console.",
  },
];

/**
 * Split a repository-relative file path into its trailing-slash directory prefix
 * and base filename for compact UI display.
 *
 * @param {string} [path=""] - Repository-relative file path to split.
 * @returns {{ dir: string, name: string }} Object containing the directory prefix (with trailing slash) and filename.
 */
export const splitFilePath = (path = "") => {
  const index = path.lastIndexOf("/");
  return { dir: path.slice(0, index + 1), name: path.slice(index + 1) };
};
