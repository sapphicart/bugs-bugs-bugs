import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-proxy/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Test build output (NEXT_DIST_DIR in the tests):
    ".test-build/**",
  ]),
]);

export default eslintConfig;
