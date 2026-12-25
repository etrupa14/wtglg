import { defineConfig, devices } from "@playwright/test";
import { assertSeparateFromDeveloperDatabase, e2eDatabaseUrl } from "./e2e/e2e-env";

const PORT = Number(process.env.E2E_PORT ?? 3200);
const isCI = !!process.env.CI;
// Only the parent process checks; the web server below gets DATABASE_URL = the e2e database.
const e2eUrl = e2eDatabaseUrl();
assertSeparateFromDeveloperDatabase(e2eUrl);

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
    // Prepare the separate e2e database first (created, migrated, seeded), then build and serve against it.
    command: `npx tsx scripts/e2e-db.ts && npm run build && npm run start -- -p ${PORT}`,
    env: { DATABASE_URL: e2eUrl, E2E_DATABASE_URL: e2eUrl },
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
