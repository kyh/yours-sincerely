import assert from "node:assert/strict";
import test from "node:test";

import { SESSION_PROCEDURE_PATHS } from "./session-procedures.ts";

test("SESSION_PROCEDURE_PATHS lists every procedure that can set or clear the cookie", () => {
  assert.deepEqual([...SESSION_PROCEDURE_PATHS].toSorted(), [
    "auth/setPassword",
    "auth/signInWithPassword",
    "auth/signOut",
    "auth/signOutEverywhere",
    "auth/signUp",
    "block/createBlock",
    "flag/createFlag",
    "flag/reportPost",
    "like/createLike",
    "post/createPost",
    "user/deleteUser",
  ]);
});

test("SESSION_PROCEDURE_PATHS leaves reads and session-neutral writes out", () => {
  for (const path of ["auth/workspace", "post/getFeed", "like/deleteLike", "user/updateUser"]) {
    assert.equal(SESSION_PROCEDURE_PATHS.includes(path), false, path);
  }
});
