import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import type { SurfaceExceptions } from "@repo/contract/surface-parity";
import { callsIn, parityProblems } from "@repo/contract/surface-parity";

const MODERATION = "Moderation is the owner's desk work, done on the site's admin page.";

const EXCEPTIONS: SurfaceExceptions = {
  extras: {},
  gaps: {
    "admin.banUser": MODERATION,
    "admin.deletePost": MODERATION,
    "admin.dismissReports": MODERATION,
    "admin.hidePost": MODERATION,
    "admin.listPosts": MODERATION,
    "admin.listReview": MODERATION,
    "admin.listUsers": MODERATION,
    "admin.overview": MODERATION,
    "admin.restorePost": MODERATION,
    "admin.unbanUser": MODERATION,
    "auth.signOutEverywhere":
      "A password reset already ends every session, so neither app has a button for this.",
  },
};

const files = await readdir(import.meta.dirname, { recursive: true });

const sources = await Promise.all(
  files.flatMap((file) =>
    /(?<!\.test)\.tsx?$/u.test(file)
      ? [readFile(path.join(import.meta.dirname, file), "utf-8")]
      : [],
  ),
);

test("the native app does what the contract does, or says why not", () => {
  assert.deepEqual(parityProblems(EXCEPTIONS, sources.flatMap(callsIn)), []);
});
