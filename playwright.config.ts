import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env.local");
} catch {
  // CI supplies variables directly.
}

const PORT = 3200;
const testDatabaseUrl = process.env.TEST_DATABASE_URL;
if (!testDatabaseUrl || !/\/so_far_test(\?|$)/.test(testDatabaseUrl)) {
  throw new Error("TEST_DATABASE_URL must point to the so_far_test database");
}

// The three widths from the UX spec (360-430px). Uses the installed Chrome so
// no browser download is needed. One worker: the specs share one database.
const viewport = (width: number, height: number) => ({
  channel: "chrome" as const,
  viewport: { width, height },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  locale: "ko-KR",
});

export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  reporter: "list",
  globalSetup: "./tests/e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "mobile-360", use: viewport(360, 740) },
    { name: "mobile-390", use: viewport(390, 844) },
    { name: "mobile-430", use: viewport(430, 932) },
  ],
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    // Never point the browser tests at development data.
    env: { DATABASE_URL: testDatabaseUrl, APP_ENV: "test" },
  },
});
