import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { flag, like, post, user } from "@repo/db/drizzle-schema";

import { createCaller } from "../test-support/router-caller.test-utils.ts";
import { POST_HISTORY_WINDOW_DAYS } from "./post-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";

after(async () => {
  await db.$client.end();
});

const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

const createFixture = async () => {
  const authorId = randomUUID();
  const updatedAt = new Date().toISOString();

  const recentId = randomUUID();
  const expiredId = randomUUID();
  const ancientId = randomUUID();
  const postIds = [recentId, expiredId, ancientId];

  await db.insert(user).values({ displayName: "Historian", id: authorId });
  await db.insert(post).values([
    {
      content: "A letter written this week",
      createdAt: daysAgo(1),
      createdBy: "Historian",
      id: recentId,
      updatedAt,
      userId: authorId,
    },
    {
      content: "A letter past the 21-day window",
      createdAt: daysAgo(30),
      createdBy: "Historian",
      id: expiredId,
      updatedAt,
      userId: authorId,
    },
    {
      content: "A letter older than the profile history window",
      createdAt: daysAgo(POST_HISTORY_WINDOW_DAYS + 10),
      createdBy: "Historian",
      id: ancientId,
      updatedAt,
      userId: authorId,
    },
  ]);

  const caller = createCaller(null);

  const cleanup = async () => {
    await db.delete(like).where(inArray(like.postId, postIds));
    await db.delete(flag).where(inArray(flag.postId, postIds));
    await db.delete(post).where(inArray(post.id, postIds));
    await db.delete(user).where(inArray(user.id, [authorId]));
  };

  return { ancientId, authorId, caller, cleanup, expiredId, recentId };
};

test("getPostsByUser hands out dates, never post ids", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const { posts } = await fixture.caller.post.getPostsByUser({ userId: fixture.authorId });

    assert.ok(posts.length > 0);

    for (const row of posts) {
      assert.deepEqual(Object.keys(row), ["createdAt"]);
      assert.equal("id" in row, false);
    }
  } finally {
    await fixture.cleanup();
  }
});

test("getPostsByUser is bounded by the profile history window", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const { posts } = await fixture.caller.post.getPostsByUser({ userId: fixture.authorId });

    assert.equal(posts.length, 2);
    const floor = new Date(Date.now() - POST_HISTORY_WINDOW_DAYS * DAY_MS);

    for (const row of posts) {
      assert.ok(new Date(`${row.createdAt}Z`) >= floor);
    }
  } finally {
    await fixture.cleanup();
  }
});

test(
  "getPost still serves a letter past the 21-day feed window",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const { post: expired } = await fixture.caller.post.getPost({ postId: fixture.expiredId });

      assert.equal(expired.id, fixture.expiredId);
      assert.equal(expired.content, "A letter past the 21-day window");
    } finally {
      await fixture.cleanup();
    }
  },
);
