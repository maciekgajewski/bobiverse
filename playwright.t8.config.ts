import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: /playback-(asof-history|map|date-card|desktop|phone)\.spec\.ts/,
  workers: 2,
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:5202", trace: "retain-on-failure" },
  webServer: {
    command: "npm run narrative:manifest && vite --host 127.0.0.1 --port 5202 --strictPort",
    url: "http://127.0.0.1:5202",
    reuseExistingServer: false,
    timeout: 120000,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
