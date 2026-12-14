import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { and, eq, inArray, like } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { flag, post, rateLimit, user } from "@repo/db/drizzle-schema";
import { inSequence } from "@repo/contract/in-sequence";

import { callerFor, createCaller } from "../test-support/router-caller.test-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { enforceRateLimits, RATE_LIMITS, rateLimitIpKey } from "../rate-limit/rate-limit.ts";

after(async () => {
  await db.$client.end();
});

const createFixture = async () => {
  const authorId = randomUUID();
  const reporterId = randomUUID();
  const postId = randomUUID();

  await db.insert(user).values([
    { displayName: "Author", id: authorId },
    { displayName: "Reporter", email: `${reporterId}@example.com`, id: reporterId },
  ]);
  await db.insert(post).values({
    content: "A letter someone would rather nobody read",
    createdBy: "Author",
    id: postId,
    updatedAt: new Date().toISOString(),
    userId: authorId,
  });

  const cleanup = async () => {
    await db.delete(flag).where(eq(flag.postId, postId));
    await db.delete(post).where(eq(post.id, postId));
    await db.delete(user).where(inArray(user.id, [authorId, reporterId]));
  };

  return { authorId, cleanup, postId, reporterId };
};

const flagOf = async (postId: string, userId: string) => {
  const [row] = await db
    .select()
    .from(flag)
    .where(and(eq(flag.postId, postId), eq(flag.userId, userId)));

  return row;
};

test(
  "a report is stored as a flag with its reason, details and contact",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const reporter = await callerFor(fixture.reporterId);

      const answer = await reporter.flag.reportPost({
        contactEmail: "me@example.com",
        details: "Names my coworker",
        postId: fixture.postId,
        reason: "personal_info",
      });

      assert.deepEqual(answer, { flag: { postId: fixture.postId } });

      const row = await flagOf(fixture.postId, fixture.reporterId);
      assert.equal(row?.reason, "personal_info");
      assert.equal(row?.comment, "Names my coworker");
      assert.equal(row?.contactEmail, "me@example.com");
      assert.equal(row?.resolved, false);
      assert.equal(row?.countsTowardHide, true, "a registered reporter is an established flagger");
    } finally {
      await fixture.cleanup();
    }
  },
);

test("a repeat report replaces the earlier one and reopens it", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const reporter = await callerFor(fixture.reporterId);
    await reporter.flag.reportPost({
      contactEmail: "me@example.com",
      postId: fixture.postId,
      reason: "spam",
    });
    await db
      .update(flag)
      .set({ resolved: true })
      .where(and(eq(flag.postId, fixture.postId), eq(flag.userId, fixture.reporterId)));

    await reporter.flag.reportPost({
      details: "It is worse than spam",
      postId: fixture.postId,
      reason: "harassment",
    });

    const rows = await db.select().from(flag).where(eq(flag.postId, fixture.postId));
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.reason, "harassment");
    assert.equal(rows[0]?.comment, "It is worse than spam");
    assert.equal(rows[0]?.contactEmail, null);
    assert.equal(rows[0]?.resolved, false);
  } finally {
    await fixture.cleanup();
  }
});

test(
  "reporting a missing letter answers NOT_FOUND and mints nobody",
  { skip: dbSuiteSkip },
  async () => {
    const before = await db.$count(user);

    await assert.rejects(
      createCaller(null).flag.reportPost({ postId: randomUUID(), reason: "spam" }),
      /Post not found/u,
    );

    assert.equal(await db.$count(user), before);
  },
);

test("a report refused by the per-IP limit mints nobody", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();
  const ip = "203.0.113.77";

  try {
    await inSequence(
      Array.from({ length: RATE_LIMITS.reportPostPerIp.limit }, (_, index) => index),
      async () => {
        await enforceRateLimits(db, [{ key: rateLimitIpKey(ip), name: "reportPostPerIp" }]);
      },
    );

    const before = await db.$count(user);

    await assert.rejects(
      createCaller(null, ip).flag.reportPost({ postId: fixture.postId, reason: "spam" }),
      /Too many attempts/u,
    );

    assert.equal(await db.$count(user), before);
    assert.equal(await db.$count(flag, eq(flag.postId, fixture.postId)), 0);
  } finally {
    await db.delete(rateLimit).where(like(rateLimit.bucket, "reportPostPerIp:%"));
    await fixture.cleanup();
  }
});
