import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { updateUserInput } from "@repo/contract/user/user-schema";
import { and, eq, inArray, or } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { flag, like, post, user } from "@repo/db/drizzle-schema";

import { callerFor } from "./test-support/router-caller.test-utils.ts";
import { dbSuiteSkip } from "./test-support/db-suite.test-utils.ts";

after(async () => {
  await db.$client.end();
});

const createFixture = async () => {
  const actorId = randomUUID();
  const victimId = randomUUID();
  const parentId = randomUUID();
  const childId = randomUUID();
  const outsiderPostId = randomUUID();
  const postIds = [parentId, childId, outsiderPostId];
  const updatedAt = new Date().toISOString();

  await db.insert(user).values([
    { displayName: "Actor", id: actorId },
    { displayName: "Victim", id: victimId },
  ]);
  await db.insert(post).values([
    {
      content: "Actor-owned parent post",
      createdBy: "Actor",
      id: parentId,
      updatedAt,
      userId: actorId,
    },
    {
      content: "Victim-authored child post",
      createdBy: "Victim",
      id: childId,
      parentId,
      updatedAt,
      userId: victimId,
    },
    {
      content: "Victim-owned independent post",
      createdBy: "Victim",
      id: outsiderPostId,
      updatedAt,
      userId: victimId,
    },
  ]);

  const caller = await callerFor(actorId);

  const cleanup = async () => {
    await db
      .delete(like)
      .where(or(inArray(like.postId, postIds), inArray(like.userId, [actorId, victimId])));
    await db
      .delete(flag)
      .where(or(inArray(flag.postId, postIds), inArray(flag.userId, [actorId, victimId])));
    await db.delete(post).where(inArray(post.id, [childId, parentId, outsiderPostId]));
    await db.delete(user).where(inArray(user.id, [actorId, victimId]));
  };

  return { actorId, caller, childId, cleanup, outsiderPostId, parentId, updatedAt, victimId };
};

test(
  "profile updates derive the actor from the authenticated context",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      await fixture.caller.user.updateUser(
        updateUserInput.parse({
          displayName: "Updated actor",
          userId: fixture.victimId,
        }),
      );

      const rows = await db
        .select({ displayName: user.displayName, id: user.id })
        .from(user)
        .where(inArray(user.id, [fixture.actorId, fixture.victimId]));

      const names = new Map(rows.map((row) => [row.id, row.displayName]));
      assert.equal(names.get(fixture.actorId), "Updated actor");
      assert.equal(names.get(fixture.victimId), "Victim");
    } finally {
      await fixture.cleanup();
    }
  },
);

test("post deletion rejects a different owner", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    await assert.rejects(
      fixture.caller.post.deletePost({ postId: fixture.outsiderPostId }),
      /Post not found/u,
    );

    const remaining = await db
      .select({ id: post.id })
      .from(post)
      .where(eq(post.id, fixture.outsiderPostId));

    assert.equal(remaining.length, 1);
  } finally {
    await fixture.cleanup();
  }
});

test(
  "owner deletion cascades through descendants, likes, and flags",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      await db.insert(like).values([
        { postId: fixture.parentId, updatedAt: fixture.updatedAt, userId: fixture.victimId },
        { postId: fixture.childId, updatedAt: fixture.updatedAt, userId: fixture.actorId },
      ]);
      await db.insert(flag).values([
        { postId: fixture.parentId, updatedAt: fixture.updatedAt, userId: fixture.actorId },
        { postId: fixture.childId, updatedAt: fixture.updatedAt, userId: fixture.victimId },
      ]);

      await fixture.caller.post.deletePost({ postId: fixture.parentId });

      const deletedIds = [fixture.parentId, fixture.childId];

      const [posts, likes, flags] = await Promise.all([
        db.select({ id: post.id }).from(post).where(inArray(post.id, deletedIds)),
        db.select().from(like).where(inArray(like.postId, deletedIds)),
        db.select().from(flag).where(inArray(flag.postId, deletedIds)),
      ]);

      assert.equal(posts.length, 0);
      assert.equal(likes.length, 0);
      assert.equal(flags.length, 0);

      const outsider = await db
        .select({ id: post.id })
        .from(post)
        .where(and(eq(post.id, fixture.outsiderPostId), eq(post.userId, fixture.victimId)));

      assert.equal(outsider.length, 1);
    } finally {
      await fixture.cleanup();
    }
  },
);
