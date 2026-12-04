import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import sonarjs from "eslint-plugin-sonarjs";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Les règles de SonarQube (bugs, code smells, complexité), en libre (LGPL-3.0).
  sonarjs.configs.recommended,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "test-results/**",
    "playwright-report/**",
    "preuves/**",
    ".forge-kit/**",
    ".claude/**",
    ".agents/**",
  ]),
]);
