import { defineConfig, devices } from "@playwright/test";

// The end-to-end smoke test, against the real API serving the built app. scripts/e2e.sh starts
// both, so there's no webServer here; run the tests through it.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // A failure is looked at, not retried until it passes.
  retries: 0,
  // "never": the default opens the report on a failure and waits, which would hold up the script.
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    // scripts/e2e.sh sets it from E2E_API_PORT; the default is the script's own.
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
