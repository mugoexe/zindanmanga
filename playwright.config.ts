import { defineConfig, devices } from "@playwright/test";
import { testEnv } from "./tests/test-env";

const baseURL = "http://localhost:3100";
export const SMTP_PORT = 3125;
export const IYZICO_PORT = 3127;

// Test dosyaları da aynı veritabanı ve depoya bağlanır.
export const appEnv = testEnv(baseURL, SMTP_PORT, IYZICO_PORT);

export default defineConfig({
  testDir: "./tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: "line",
  // Service worker yalnızca offline.spec.ts'de açık: derleme dosyalarını
  // kendi önbelleğinden verince page.route ile kurulan yavaş ağ ve kesik
  // kod denemeleri onu görmez.
  use: { baseURL, trace: "on-first-retry", serviceWorkers: "block" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "pnpm db:deploy && pnpm build && pnpm start --port 3100",
    env: appEnv,
    url: baseURL,
    timeout: 180_000,
    reuseExistingServer: false,
  },
});
