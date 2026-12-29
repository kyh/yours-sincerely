import { defineConfig } from "oxlint";
import outtrue from "outtrue/configs/strict.json" with { type: "json" };
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import landmines from "ultracite/oxlint/landmines";
import next from "ultracite/oxlint/next";
import react from "ultracite/oxlint/react";

const outtrueRules = Object.fromEntries(
  Object.keys(outtrue.rules).map((rule) => [rule, "error" as const]),
);

const nextPackages = ["apps/web/**", "packages/service/**"];

const noDirectDatabase = {
  group: ["@repo/db", "@repo/db/*"],
  message: "Only packages/service talks to Postgres. Go through an oRPC procedure.",
};

export default defineConfig({
  extends: [core, react, antiSlop, landmines],
  jsPlugins: [
    ...landmines.jsPlugins,
    ...outtrue.jsPlugins,
    "./scripts/lint/yours-sincerely-plugin.ts",
  ],
  settings: {
    outtrue: {
      alias: { "#/": "src/", "@repo/ui/components/": "../../packages/ui/src/components/" },
      primitives: ["@repo/ui/components/", "src/components"],
    },
  },
  options: { denyWarnings: true, reportUnusedDisableDirectives: "error", typeAware: true },
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    ".expo",
    ".claude",
    ".codex",
    ".agents",
    ".vercel",
    "apps/expo/android",
    "apps/expo/ios",
    "apps/mobile/android",
    "apps/mobile/ios",
    "packages/db/supabase",
  ],
  overrides: [
    {
      files: ["apps/**", "packages/**"],
      rules: {
        ...outtrueRules,
        "outtrue/index-in-sync": "off",
        "outtrue/layout-only-classname": [
          "error",
          {
            allow: ["^capitalize$", "^cursor-"],
            allowFor: {
              Logo: ["^bg-", "^rounded-", "^text-"],
              Skeleton: ["^rounded", "^text-"],
              Spinner: ["^text-"],
            },
          },
        ],
        "outtrue/logical-properties": "off",
        "outtrue/text-contrast": ["error", { level: "AA" }],
      },
    },
    {
      files: ["**/env.ts"],
      rules: { "node/no-process-env": "off" },
    },
    { files: nextPackages, plugins: next.plugins, rules: next.rules },
    {
      files: ["apps/expo/**"],
      rules: {
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                message:
                  "Server code: it bundles next/headers, bcrypt and postgres into Metro. Wire types come from @repo/contract; shared runtime code belongs in @repo/contract.",
                name: "@repo/service",
              },
            ],
            patterns: [noDirectDatabase],
          },
        ],
      },
    },
    {
      files: ["apps/web/**", "packages/contract/**", "packages/ui/**"],
      rules: { "no-restricted-imports": ["error", { patterns: [noDirectDatabase] }] },
    },
    {
      files: ["apps/expo/**"],
      rules: { "import/extensions": "off" },
    },
    {
      files: ["packages/ui/**"],
      rules: {
        "outtrue/layout-only-classname": "off",
        "outtrue/no-important": ["error", { allow: ["^top-1/2!$"] }],
        "outtrue/no-reach-in-selectors": "off",
      },
    },
  ],
  rules: {
    "anti-slop/require-safety-comment-for-type-assertion": "off",
    "import/extensions": ["error", "always", { checkTypeImports: true, ignorePackages: true }],
    "node/no-process-env": "error",
    "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
    "typescript/no-floating-promises": [
      "error",
      {
        allowForKnownSafeCalls: [
          { from: "package", package: "node:test", name: ["describe", "it", "suite", "test"] },
        ],
      },
    ],
    "typescript/switch-exhaustiveness-check": [
      "error",
      { considerDefaultExhaustiveForUnions: true },
    ],
    "yours-sincerely/no-server-actions": "error",
  },
});
