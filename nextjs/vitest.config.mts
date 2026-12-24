import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "~": `${import.meta.dirname}/src` } },
  test: {
    include: ["tests/**/*.test.ts"],
    env: {
      USE_MOCK_RESPONSES: "true",
      DATABASE_URL: "postgresql://unused:unused@localhost:1/unused",
    },
  },
});
