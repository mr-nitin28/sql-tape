import { defineConfig, devices } from "@playwright/test";

const browser = process.env.SQL_LAB_BROWSER;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90000,
  expect: { timeout: 16000 },
  workers: 1,
  use: { baseURL: "http://127.0.0.1:4179", trace: "retain-on-failure" },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        channel: browser === "chrome" ? "chrome" : undefined,
      },
    },
    ...(process.env.SQL_LAB_MATRIX
      ? [
          { name: "firefox", use: { ...devices["Desktop Firefox"] } },
          { name: "webkit", use: { ...devices["Desktop Safari"] } },
        ]
      : []),
  ],
  webServer: {
    command: "npm run preview -- --host 127.0.0.1 --port 4179 --strictPort",
    url: "http://127.0.0.1:4179",
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
