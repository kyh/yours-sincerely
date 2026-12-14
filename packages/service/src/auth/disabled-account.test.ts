import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { like, post, user } from "@repo/db/drizzle-schema";

import { callerFor, runWithoutCookieScope } from "../test-support/router-caller.test-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { createPasswordHash } from "./session.ts";

after(async () => {
  await db.$client.end();
});

const forbidden = { code: "FORBIDDEN" };

test(
  "a disabled account can't write, edit its profile or sign in",
  { skip: dbSuiteSkip },
  async () => {
    const userId = randomUUID();
    const authorId = randomUUID();
    const postId = randomUUID();
    const email = `disabled-${userId}@example.test`;

    await db.insert(user).values([
      {
        disabled: true,
        displayName: "Disabled",
        email,
        id: userId,
        passwordHash: await createPasswordHash("correct horse"),
      },
      { displayName: "Author", id: authorId },
    ]);
    await db.insert(post).values({
      content: "A letter someone else wrote, long enough to satisfy the content floor.",
      createdBy: "Author",
      id: postId,
      updatedAt: new Date().toISOString(),
      userId: authorId,
    });

    try {
      const caller = await callerFor(userId);

      await assert.rejects(
        caller.post.createPost({
          content: "A letter from a disabled account, long enough to pass the content floor.",
        }),
        forbidden,
      );
      await assert.rejects(
        caller.post.createPost({
          content: "A reply from a disabled account, long enough to pass the content floor.",
          parentId: postId,
        }),
        forbidden,
      );
      await assert.rejects(caller.like.createLike({ postId }), forbidden);
      await assert.rejects(caller.flag.createFlag({ postId }), forbidden);
      await assert.rejects(caller.block.createBlock({ blockingId: authorId }), forbidden);
      await assert.rejects(caller.user.updateUser({ displayName: "Renamed" }), forbidden);
      await assert.rejects(
        runWithoutCookieScope(
          async () => await caller.auth.signInWithPassword({ email, password: "correct horse" }),
        ),
        forbidden,
      );

      const written = await db.select().from(post).where(eq(post.userId, userId));
      assert.equal(written.length, 0);
    } finally {
      await db.delete(like).where(eq(like.userId, userId));
      await db.delete(post).where(inArray(post.userId, [userId, authorId]));
      await db.delete(user).where(inArray(user.id, [userId, authorId]));
    }
  },
);
