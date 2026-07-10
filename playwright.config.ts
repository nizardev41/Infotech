import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 30000,
  use: {
    headless: true
  },
  webServer: {
    command: "npx serve -l 3000 .",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 30000
  }
});
