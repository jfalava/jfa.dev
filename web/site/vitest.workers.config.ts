import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/** Runs Keweke's Durable Objects and API in workerd. `bun test` covers the rest. */
export default defineConfig({
  plugins: [cloudflareTest({ wrangler: { configPath: "./wrangler.test.jsonc" } })],
  test: {
    include: ["test/**/*.test.ts"],
    // workerd and the Durable Objects can take longer to start than Vitest's 5 seconds in CI.
    testTimeout: 15_000,
  },
});
