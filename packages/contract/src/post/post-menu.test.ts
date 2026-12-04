import assert from "node:assert/strict";
import test from "node:test";

import { postMenuActions } from "./post-menu.ts";

test("a viewer without a session can only report", () => {
  assert.deepEqual(postMenuActions({ userId: "author" }, undefined), ["report"]);
});

test("the author can report or delete their own letter", () => {
  assert.deepEqual(postMenuActions({ userId: "author" }, "author"), ["report", "delete"]);
});

test("anyone else signed in can report, flag or block", () => {
  assert.deepEqual(postMenuActions({ userId: "author" }, "reader"), ["report", "flag", "block"]);
});
