import { defineConfig } from "vitest/config";
import { TEST_ENV } from "./tests/testEnv";

export default defineConfig({
  test: {
    environment: "node",
    env: TEST_ENV,
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      exclude: ["src/scripts/**", "src/server.ts", "src/types/**"],
      reporter: ["text", "html"],
    },
  },
});