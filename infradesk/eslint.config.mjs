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
    "out/**",
    "build/**",
    "next-env.d.ts",
    "prisma/seed.cjs",
  ]),
  {
    files: ["app/**/*.tsx", "components/**/*.tsx"],
    rules: {
      // Data is loaded after network/socket events; this React Compiler heuristic
      // incorrectly treats the async loaders as synchronous state updates.
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/exhaustive-deps": "off",
      // Socket handlers are intentionally invoked by user events, not during render.
      "react-hooks/refs": "off",
    },
  },
]);

export default eslintConfig;
