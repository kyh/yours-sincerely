import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import type { SurfaceExceptions } from "@repo/contract/surface-parity";
import { callsIn, parityProblems } from "@repo/contract/surface-parity";

const PHONE_ONLY = "The site sends no push. It shows replies on the notifications page.";

const EXCEPTIONS: SurfaceExceptions = {
  extras: {},
  gaps: {
    "auth.signOutEverywhere":
      "A password reset already ends every session, so neither app has a button for this.",
    "push.register": PHONE_ONLY,
    "push.unregister": PHONE_ONLY,
  },
};

const ANSWERS_MACHINES = /^app\/(?:api\/|sitemap\.ts$)/u;

const files = await readdir(import.meta.dirname, { recursive: true });

const sources = await Promise.all(
  files.flatMap((file) =>
    /(?<!\.test)\.tsx?$/u.test(file) && !ANSWERS_MACHINES.test(file)
      ? [readFile(path.join(import.meta.dirname, file), "utf-8")]
      : [],
  ),
);

test("the web app does what the contract does, or says why not", () => {
  assert.deepEqual(parityProblems(EXCEPTIONS, sources.flatMap(callsIn)), []);
});
