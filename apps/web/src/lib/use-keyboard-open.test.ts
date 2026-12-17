import assert from "node:assert/strict";
import { test } from "node:test";

import { keyboardOpen } from "./use-keyboard-open.ts";

test("a keyboard is open only while typing in a page that has shrunk", () => {
  assert.equal(keyboardOpen({ editing: true, height: 420, tallest: 800 }), true);
});

test("a dismissed keyboard leaves focus but not a shrunk page", () => {
  assert.equal(keyboardOpen({ editing: true, height: 800, tallest: 800 }), false);
});

test("split screen shrinks the page with nothing being typed", () => {
  assert.equal(keyboardOpen({ editing: false, height: 400, tallest: 800 }), false);
});

test("a hardware keyboard types without shrinking the page", () => {
  assert.equal(keyboardOpen({ editing: true, height: 790, tallest: 800 }), false);
});
