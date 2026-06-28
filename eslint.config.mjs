import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next 16 bundles eslint-plugin-react-hooks v6, whose
    // React Compiler ruleset flags idiomatic patterns this (non-Compiler)
    // codebase relies on — fetch-on-mount effects and multi-setState
    // handlers. They report style, not bugs, so we disable them while
    // keeping the rest of the recommended hooks rules (e.g. exhaustive-deps).
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
    },
  },
  globalIgnores([
    "src/__tests__/**",
    "src/e2e/**",
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "node_modules/**",
  ]),
]);
