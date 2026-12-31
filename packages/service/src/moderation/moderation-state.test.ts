import assert from "node:assert/strict";
import { test } from "node:test";

import type { ModerationEvent, ModerationState } from "./moderation-state.ts";
import { FLAG_HIDE_THRESHOLD, nextModerationState, PUBLISHED_STATE } from "./moderation-state.ts";

type Current = ModerationState & { flagCount: number };

const published = { ...PUBLISHED_STATE, flagCount: 0 };

const heldByModel: Current = {
  flagCount: 0,
  heldBy: "MODEL",
  moderationNote: "hate: slur",
  status: "HELD",
};

const heldByReports: Current = {
  flagCount: 4,
  heldBy: "REPORTS",
  moderationNote: null,
  status: "HELD",
};

const hidden: Current = { ...heldByModel, status: "HIDDEN" };

const modelFlagged: ModerationEvent = { kind: "modelFlagged", note: "hate: slur" };

test("the model holds a published letter, with its note", () => {
  assert.deepEqual(nextModerationState(published, modelFlagged), {
    heldBy: "MODEL",
    moderationNote: "hate: slur",
    status: "HELD",
  });
});

test("reports hold a letter only once its counting flags pass the threshold", () => {
  const atThreshold = { ...published, flagCount: FLAG_HIDE_THRESHOLD };

  assert.equal(nextModerationState(atThreshold, { kind: "reported" }), null);
  assert.deepEqual(
    nextModerationState(
      { ...atThreshold, flagCount: FLAG_HIDE_THRESHOLD + 1 },
      { kind: "reported" },
    ),
    { heldBy: "REPORTS", moderationNote: null, status: "HELD" },
  );
});

test("a letter already out of view stays as it is when held again", () => {
  for (const current of [heldByModel, heldByReports, hidden]) {
    assert.equal(nextModerationState({ ...current, flagCount: 9 }, { kind: "reported" }), null);
    assert.equal(nextModerationState(current, modelFlagged), null);
  }
});

test("keeping a letter hidden remembers who held it", () => {
  assert.deepEqual(nextModerationState(heldByModel, { kind: "adminHid" }), {
    heldBy: "MODEL",
    moderationNote: "hate: slur",
    status: "HIDDEN",
  });
  assert.deepEqual(nextModerationState(heldByReports, { kind: "adminHid" }), {
    heldBy: "REPORTS",
    moderationNote: null,
    status: "HIDDEN",
  });
  assert.deepEqual(nextModerationState(published, { kind: "adminHid" }), {
    heldBy: "ADMIN",
    moderationNote: null,
    status: "HIDDEN",
  });
  assert.equal(nextModerationState(hidden, { kind: "adminHid" }), null);
});

test("restoring publishes a letter, keeping only what the model held it for", () => {
  const hiddenByAdmin: Current = { ...hidden, heldBy: "ADMIN" };
  const shown = { heldBy: "MODEL", moderationNote: "hate: slur", status: "PUBLISHED" };

  for (const current of [heldByModel, hidden]) {
    assert.deepEqual(nextModerationState(current, { kind: "adminRestored" }), shown);
  }

  for (const current of [heldByReports, hiddenByAdmin]) {
    assert.deepEqual(nextModerationState(current, { kind: "adminRestored" }), PUBLISHED_STATE);
  }

  assert.equal(nextModerationState(published, { kind: "adminRestored" }), null);
});

test("a letter shown against the model's hold can be held by reports or hidden again", () => {
  const shown: Current = { ...heldByModel, status: "PUBLISHED" };

  assert.deepEqual(nextModerationState({ ...shown, flagCount: 9 }, { kind: "reported" }), {
    heldBy: "REPORTS",
    moderationNote: null,
    status: "HELD",
  });
  assert.deepEqual(nextModerationState(shown, { kind: "adminHid" }), {
    heldBy: "MODEL",
    moderationNote: "hate: slur",
    status: "HIDDEN",
  });
});

test("dismissing reports never changes a letter's state", () => {
  for (const current of [published, heldByModel, heldByReports, hidden]) {
    assert.equal(nextModerationState(current, { kind: "adminDismissed" }), null);
  }
});
