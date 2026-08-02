import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/__tests__/setup.ts"],
    coverage: {
      provider: "v8",
      // Measured set is explicit. Previously it was emergent — v8 only reports
      // files the tests import, so the single 80% gate was really "80% of
      // lib/", and adding the API integration suite silently changed what the
      // number meant. Naming the scope keeps the gate honest.
      include: ["src/lib/**", "src/app/api/**"],
      thresholds: {
        // Pure logic. This is where correctness lives and the bar stays high.
        "src/lib/**": { lines: 90, branches: 80 },
        // Route handlers. Their security properties — auth enforcement, userId
        // scoping, no-writes-when-signed-out — are asserted behaviourally in
        // src/__tests__/integration/api, which line coverage doesn't capture.
        // This floor is a ratchet: raise it as routes gain happy-path tests,
        // never lower it. Before this suite existed they weren't measured at all.
        "src/app/api/**": { lines: 40, branches: 22 },
      },
      exclude: [
        "node_modules/**",
        "src/__tests__/**",
        "src/e2e/**",
        "*.config.*",
        ".next/**",
        // Client factories: `createClient(url, key, opts)` and nothing else.
        // Every test mocks them at the module boundary, so covering them would
        // exercise the Supabase SDK rather than any code of ours.
        "src/lib/supabase/**",
        // Thin wrappers over browser APIs (Web Audio, Screen Wake Lock) and a
        // two-line clsx/tailwind-merge re-export. Testing these would assert
        // that the mocks we wrote return what we told them to.
        "src/lib/sound.ts",
        "src/lib/useWakeLock.ts",
        "src/lib/utils.ts",
      ],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
