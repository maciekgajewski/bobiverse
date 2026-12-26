import { defineConfig } from "vitest/config";

// Landing-gate config: the full animation-point prefix-stability check.
// Fast `npm test` uses vitest.config.ts, which does not include tests/prefix.
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/prefix/**/*.test.ts"],
  },
});
