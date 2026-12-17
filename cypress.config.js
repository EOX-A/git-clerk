import { defineConfig } from "cypress";

export default defineConfig({
  e2e: {
    baseUrl: "http://localhost:3001",
    projectId: "git-clerk",
    testIsolation: true,
    viewportWidth: 1366,
    viewportHeight: 768,
  },
});
