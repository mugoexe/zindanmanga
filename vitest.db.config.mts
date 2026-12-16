import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { testEnv } from "./tests/test-env.ts";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    globalSetup: "tests/integration/global-setup.ts",
    env: testEnv("http://localhost:3000", 3125),
    // Testler aynı veritabanını paylaşır.
    fileParallelism: false,
  },
});
