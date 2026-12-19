import assert from "node:assert/strict";
import test from "node:test";

import { adminHref, parseAdminView, permalinkOf } from "./admin-view.ts";

test("an unknown or missing tab opens the report queue", () => {
  assert.deepEqual(parseAdminView({}), { tab: "reports" });
  assert.deepEqual(parseAdminView({ tab: "nope" }), { tab: "reports" });
  assert.deepEqual(parseAdminView({ tab: ["users", "posts"] }), { tab: "reports" });
});

test("the posts tab keeps its writer filter only when one is named", () => {
  assert.deepEqual(parseAdminView({ tab: "posts", userId: "u1" }), { tab: "posts", userId: "u1" });
  assert.deepEqual(parseAdminView({ tab: "posts", userId: "" }), { tab: "posts" });
  assert.deepEqual(parseAdminView({ tab: "users", userId: "u1" }), { tab: "users" });
});

test("a view round-trips through its href", () => {
  const views = [
    { tab: "reports" },
    { tab: "users" },
    { tab: "posts" },
    { tab: "posts", userId: "a b&c" },
  ] as const;

  for (const view of views) {
    const url = new URL(adminHref(view), "http://localhost");
    assert.deepEqual(parseAdminView(Object.fromEntries(url.searchParams)), view);
  }
});

test("a comment links to its letter", () => {
  assert.equal(permalinkOf({ id: "c", parentId: "p" }), "/posts/p");
  assert.equal(permalinkOf({ id: "p", parentId: null }), "/posts/p");
});
