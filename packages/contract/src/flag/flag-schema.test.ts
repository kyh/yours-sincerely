import assert from "node:assert/strict";
import test from "node:test";

import {
  createFlagInput,
  FLAG_REASON_LABELS,
  FLAG_REASONS,
  reportPostInput,
} from "./flag-schema.ts";

test("a blank flag reason is dropped, not stored and not refused", () => {
  for (const reason of ["", "   ", "\n\t"]) {
    assert.equal(createFlagInput.parse({ postId: "p", reason }).reason, undefined);
  }
});

test("a flag reason is trimmed and kept", () => {
  assert.deepEqual(createFlagInput.parse({ postId: "p", reason: "  spam  " }), {
    postId: "p",
    reason: "spam",
  });
});

test("every report reason has a label", () => {
  assert.deepEqual(Object.keys(FLAG_REASON_LABELS).toSorted(), [...FLAG_REASONS].toSorted());
});

test("a report needs only a post; blanks are dropped", () => {
  assert.deepEqual(reportPostInput.parse({ postId: "p" }), { postId: "p" });
  assert.deepEqual(
    reportPostInput.parse({ contactEmail: "  ", details: " \n", postId: "p", reason: "" }),
    { contactEmail: undefined, details: undefined, postId: "p", reason: undefined },
  );
});

test("a report keeps trimmed details and contact address", () => {
  assert.deepEqual(
    reportPostInput.parse({
      contactEmail: " me@example.com ",
      details: "  names my coworker  ",
      postId: "p",
      reason: "personal_info",
    }),
    {
      contactEmail: "me@example.com",
      details: "names my coworker",
      postId: "p",
      reason: "personal_info",
    },
  );
});

test("a report refuses an unknown reason and a malformed contact address", () => {
  assert.equal(reportPostInput.safeParse({ postId: "p", reason: "boring" }).success, false);
  assert.equal(
    reportPostInput.safeParse({ contactEmail: "not-an-email", postId: "p" }).success,
    false,
  );
});

test("'something else' needs no details", () => {
  assert.equal(reportPostInput.safeParse({ postId: "p", reason: "other" }).success, true);
});

test("report details are capped", () => {
  assert.equal(
    reportPostInput.safeParse({ details: "x".repeat(1001), postId: "p" }).success,
    false,
  );
});
