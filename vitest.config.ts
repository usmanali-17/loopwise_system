import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = { "@": path.resolve("src"), "server-only": path.resolve("tests/empty.ts") };
export default defineConfig({
  resolve: { alias },
  test: {
    maxWorkers: 6,
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], setupFiles: ["tests/env.ts"] } },
      { resolve: { alias }, test: { name: "integration", include: ["tests/integration/**/*.test.ts"], globalSetup: ["tests/global-setup.ts"], setupFiles: ["tests/env.ts", "tests/db-setup.ts"], testTimeout: 20_000, hookTimeout: 30_000 } },
    ],
  },
});
