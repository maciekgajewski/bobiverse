import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // Local 3-browser runs share one machine. Playwright's default is 50% of
  // CPUs (6 workers on a 12-thread workstation such as piotr: AMD Ryzen 5
  // 5600, 6 cores / 12 threads, 60 GiB). That can open several WebGL maps
  // at once and starve the 30s default budget. Cap at 2 so at most two
  // browser projects or files run together, leaving cores for Vite and the
  // compositor. CI already launches one browser per job with --workers=1
  // and is left unchanged.
  ...(process.env.CI ? {} : { workers: 2 }),
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev",
    cwd: import.meta.dirname,
    url: "http://127.0.0.1:5173",
    reuseExistingServer: false,
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    {
      name: "firefox",
      // Firefox's native headless WebGL path is not portable across Linux GL
      // drivers (Mozilla 1375585). The npm wrapper already supplies Xvfb.
      use: { ...devices["Desktop Firefox"], headless: false },
    },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
});
