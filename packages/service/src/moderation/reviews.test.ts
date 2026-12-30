import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { moderationReview, post, user } from "@repo/db/drizzle-schema";

import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { callerFor } from "../test-support/router-caller.test-utils.ts";
import type { ModerationState } from "./moderation-state.ts";
import { PUBLISHED_STATE } from "./moderation-state.ts";
import { findUndescribed, loadReviews, saveDescription } from "./reviews.ts";

after(async () => {
  await db.$client.end();
});

const HELD_NOTE = "harassment: Mocks a well-known athlete";

const DECLINED_NOTE = "other: The moderation model declined to read this letter.";

const heldByModel = (moderationNote: string): ModerationState => ({
  heldBy: "MODEL",
  moderationNote,
  status: "HELD",
});

const createFixture = async (state: ModerationState, createdAt?: string) => {
  const adminId = randomUUID();
  const authorId = randomUUID();
  const letterId = randomUUID();

  await db.insert(user).values([
    { displayName: "Admin", id: adminId, role: "ADMIN" },
    { displayName: "Author", id: authorId },
  ]);
  await db.insert(post).values({
    ...state,
    content: "An invented letter, long enough to satisfy the content floor.",
    id: letterId,
    userId: authorId,
    ...(createdAt === undefined ? {} : { createdAt }),
  });

  const caller = await callerFor(adminId);

  const reviewOf = async () =>
    await db
      .select({ decision: moderationReview.decision, note: moderationReview.note })
      .from(moderationReview)
      .where(eq(moderationReview.postId, letterId));

  const cleanup = async () => {
    await db.delete(post).where(eq(post.id, letterId));
    await db.delete(user).where(inArray(user.id, [adminId, authorId]));
  };

  return { admin: caller.admin, cleanup, letterId, reviewOf };
};

test(
  "overruling a model hold is recorded, and hiding the letter again turns it around",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, cleanup, letterId, reviewOf } = await createFixture(heldByModel(HELD_NOTE));

    try {
      await admin.restorePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), [{ decision: "SHOWN", note: HELD_NOTE }]);

      const latest = await loadReviews(db);
      assert.deepEqual(latest[0], { decision: "SHOWN", note: HELD_NOTE });

      await admin.hidePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), [{ decision: "KEPT", note: HELD_NOTE }]);
    } finally {
      await cleanup();
    }
  },
);

test(
  "keeping a model hold hidden is recorded, and goes when the letter is deleted",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, cleanup, letterId, reviewOf } = await createFixture(heldByModel(HELD_NOTE));

    try {
      await admin.hidePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), [{ decision: "KEPT", note: HELD_NOTE }]);

      await admin.deletePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), []);
    } finally {
      await cleanup();
    }
  },
);

test(
  "restoring a letter the model never judged records nothing",
  { skip: dbSuiteSkip },
  async () => {
    const states = [
      heldByModel(DECLINED_NOTE),
      { heldBy: "REPORTS", moderationNote: null, status: "HELD" },
    ] satisfies ModerationState[];

    await Promise.all(
      states.map(async (state) => {
        const { admin, cleanup, letterId, reviewOf } = await createFixture(state);

        try {
          await admin.restorePost({ postId: letterId });
          assert.deepEqual(await reviewOf(), []);
        } finally {
          await cleanup();
        }
      }),
    );
  },
);

test(
  "a hidden letter the model had let through is described once, and restoring it forgets that",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, cleanup, letterId, reviewOf } = await createFixture(PUBLISHED_STATE);
    const note = "harassment: Turns a group against someone";

    try {
      assert.equal(await findUndescribed(db, letterId), null);

      await admin.hidePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), []);
      assert.match((await findUndescribed(db, letterId)) ?? "", /invented letter/u);

      await saveDescription(db, letterId, note);
      assert.deepEqual(await reviewOf(), [{ decision: "KEPT", note }]);
      assert.equal(await findUndescribed(db, letterId), null);

      const { items } = await admin.listReview({ postId: letterId });
      assert.equal(items[0]?.post.moderationNote, note);

      await admin.restorePost({ postId: letterId });
      assert.deepEqual(await reviewOf(), []);
    } finally {
      await cleanup();
    }
  },
);

test("a description that arrives after a restore is dropped", { skip: dbSuiteSkip }, async () => {
  const { admin, cleanup, letterId, reviewOf } = await createFixture(PUBLISHED_STATE);

  try {
    await admin.hidePost({ postId: letterId });
    await admin.restorePost({ postId: letterId });
    await saveDescription(db, letterId, HELD_NOTE);

    assert.deepEqual(await reviewOf(), []);
  } finally {
    await cleanup();
  }
});

test(
  "a letter from before the model check is never picked up for a description",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, cleanup, letterId } = await createFixture(
      PUBLISHED_STATE,
      "2026-11-05 08:00:00.000",
    );

    try {
      await admin.hidePost({ postId: letterId });
      assert.equal(await findUndescribed(db, letterId), null);
    } finally {
      await cleanup();
    }
  },
);
