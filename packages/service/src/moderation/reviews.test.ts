import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { post, user } from "@repo/db/drizzle-schema";

import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { callerFor, createCaller } from "../test-support/router-caller.test-utils.ts";
import type { ModerationState } from "./moderation-state.ts";
import { PUBLISHED_STATE } from "./moderation-state.ts";
import { findUndescribed, loadReviews, saveDescription } from "./reviews.ts";

after(async () => {
  await db.$client.end();
});

const DECLINED_NOTE = "other: The moderation model declined to read this letter.";

const heldByModel = (moderationNote: string) =>
  ({ heldBy: "MODEL", moderationNote, status: "HELD" }) satisfies ModerationState;

const createFixture = async (state: ModerationState, createdAt = new Date().toISOString()) => {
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
    createdAt,
    id: letterId,
    userId: authorId,
  });

  const [admin, author] = await Promise.all([callerFor(adminId), callerFor(authorId)]);

  const cleanup = async () => {
    await db.delete(post).where(eq(post.id, letterId));
    await db.delete(user).where(inArray(user.id, [adminId, authorId]));
  };

  return { admin: admin.admin, author, cleanup, letterId };
};

const uniqueNote = () => `harassment: Mocks an athlete ${randomUUID()}`;

const decisionsOn = async (note: string) => {
  const reviews = await loadReviews(db);

  return reviews.filter((review) => review.note === note).map(({ decision }) => decision);
};

test(
  "showing a letter the model held is a lesson, and hiding it again turns that around",
  { skip: dbSuiteSkip },
  async () => {
    const note = uniqueNote();
    const { admin, cleanup, letterId } = await createFixture(heldByModel(note));

    try {
      assert.deepEqual(await decisionsOn(note), []);

      await admin.restorePost({ postId: letterId });
      assert.deepEqual(await decisionsOn(note), ["SHOWN"]);

      await admin.hidePost({ postId: letterId });
      assert.deepEqual(await decisionsOn(note), ["KEPT"]);

      await admin.deletePost({ postId: letterId });
      assert.deepEqual(await decisionsOn(note), []);
    } finally {
      await cleanup();
    }
  },
);

test(
  "a shown letter leaves the queue, and nobody but admins sees what the model said",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, author, cleanup, letterId } = await createFixture(heldByModel(uniqueNote()));
    const reader = createCaller(null);

    try {
      await admin.restorePost({ postId: letterId });

      const { items } = await admin.listReview({ queue: "pending" });
      assert.ok(items.every((item) => item.post.id !== letterId));

      const views = await Promise.all(
        [author, reader].map(async (caller) => await caller.post.getPost({ postId: letterId })),
      );

      const { posts } = await reader.post.getFeed({ limit: 50 });
      const inFeed = posts.find((row) => row.id === letterId);
      assert.ok(inFeed);

      for (const seen of [...views.map((view) => view.post), inFeed]) {
        assert.equal(Object.hasOwn(seen, "heldBy"), false);
        assert.equal(Object.hasOwn(seen, "moderationNote"), false);
      }
    } finally {
      await cleanup();
    }
  },
);

test(
  "a letter held by reports teaches nothing when it is restored",
  { skip: dbSuiteSkip },
  async () => {
    const { admin, cleanup, letterId } = await createFixture({
      heldBy: "REPORTS",
      moderationNote: null,
      status: "HELD",
    });

    try {
      await admin.restorePost({ postId: letterId });

      const { items } = await admin.listReview({ postId: letterId });
      assert.deepEqual(
        items.map((item) => [item.post.status, item.post.heldBy, item.post.moderationNote]),
        [["PUBLISHED", null, null]],
      );
    } finally {
      await cleanup();
    }
  },
);

test(
  "a hidden letter without a reason is described once, and restoring it forgets that",
  { skip: dbSuiteSkip },
  async () => {
    await Promise.all(
      [PUBLISHED_STATE, heldByModel(DECLINED_NOTE)].map(async (state) => {
        const note = uniqueNote();
        const { admin, cleanup, letterId } = await createFixture(state);

        try {
          assert.equal(await findUndescribed(db, letterId), null);

          await admin.hidePost({ postId: letterId });
          assert.match((await findUndescribed(db, letterId)) ?? "", /invented letter/u);

          await saveDescription(db, letterId, note);
          assert.deepEqual(await decisionsOn(note), ["KEPT"]);
          assert.equal(await findUndescribed(db, letterId), null);

          await admin.restorePost({ postId: letterId });
          assert.deepEqual(await decisionsOn(note), []);
        } finally {
          await cleanup();
        }
      }),
    );
  },
);

test("a description that arrives after a restore is dropped", { skip: dbSuiteSkip }, async () => {
  const note = uniqueNote();
  const { admin, cleanup, letterId } = await createFixture(PUBLISHED_STATE);

  try {
    await admin.hidePost({ postId: letterId });
    await admin.restorePost({ postId: letterId });
    await saveDescription(db, letterId, note);

    assert.deepEqual(await decisionsOn(note), []);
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
