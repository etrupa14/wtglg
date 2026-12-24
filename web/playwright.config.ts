import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    // Locally, use the installed Chrome instead of downloading a browser; CI installs Chromium.
    ...(isCI ? {} : { channel: "chrome" }),
  },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], ...(isCI ? {} : { channel: "chrome" }) } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], ...(isCI ? {} : { channel: "chrome" }) } },
  ],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
