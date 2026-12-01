import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { it } from "node:test";
import { z } from "zod";

const readJson = <Schema extends z.ZodType>(file: string, schema: Schema) =>
  schema.parse(JSON.parse(readFileSync(file, "utf-8")));

const appRoot = path.join(import.meta.dirname, "..");

it("EAS installs the same pnpm as the root packageManager", () => {
  const { packageManager } = readJson(
    path.join(appRoot, "../../package.json"),
    z.object({ packageManager: z.string() }),
  );

  const eas = readJson(
    path.join(appRoot, "eas.json"),
    z.object({ build: z.object({ base: z.object({ pnpm: z.string() }) }) }),
  );

  assert.equal(packageManager, `pnpm@${eas.build.base.pnpm}`);
});

it("EAS builds on an exact Node inside the root devEngines major", () => {
  const { devEngines } = readJson(
    path.join(appRoot, "../../package.json"),
    z.object({ devEngines: z.object({ runtime: z.object({ version: z.string() }) }) }),
  );

  const eas = readJson(
    path.join(appRoot, "eas.json"),
    z.object({ build: z.object({ base: z.object({ node: z.string() }) }) }),
  );

  const major = devEngines.runtime.version.replace(/\.x$/u, "");
  assert.match(eas.build.base.node, new RegExp(`^${major}\\.\\d+\\.\\d+$`, "u"));
});

it("Expo resolves the SDK-blessed TypeScript 6", () => {
  const require = createRequire(import.meta.url);

  const { version } = readJson(
    require.resolve("typescript/package.json"),
    z.object({ version: z.string() }),
  );

  assert.match(version, /^6\./u);
});
