import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// Resolve the "@/..." path alias (tsconfig paths) so tests can import modules
// that use it transitively, exactly as the app does.
export default defineConfig({
  // Playwright specs (e2e/) run with `npm run test:e2e`, not vitest. scripts/evals/ makes paid model calls and is run
  // by hand only (docs/editor/CREATIVE_DECISIONS.md section 11).
  test: { exclude: ["e2e/**", "node_modules/**", "docs/**", "scripts/evals/**"] },
  // TSX is compiled for tests (tsconfig keeps JSX for Next): only tests that draw a component's markup import one
  // (components/studio/BriefPanel.markup.test.ts).
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
});
