import { defineConfig, devices } from "@playwright/test";
import { testEnv } from "./tests/test-env";

const baseURL = "http://localhost:3100";
export const SMTP_PORT = 3125;

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "line",
  use: { baseURL, trace: "on-first-retry" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm db:deploy && pnpm build && pnpm start --port 3100",
    env: testEnv(baseURL, SMTP_PORT),
    url: baseURL,
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
