import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { post, user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { callerFor, createCaller } from "../test-support/router-caller.test-utils.ts";

after(async () => {
  await db.$client.end();
});

test(
  "a held letter stays out of the feed and is served on its permalink to its author alone",
  { skip: dbSuiteSkip },
  async () => {
    const authorId = randomUUID();
    const readerId = randomUUID();
    const heldId = randomUUID();
    const heldCommentId = randomUUID();
    const publishedId = randomUUID();
    const updatedAt = new Date().toISOString();

    await db.insert(user).values([
      { displayName: "Held author", id: authorId },
      { displayName: "Reader", id: readerId },
    ]);
    await db.insert(post).values([
      {
        content: "A letter the check held back",
        id: heldId,
        moderationNote: "spam: Advertising",
        status: "HELD",
        updatedAt,
        userId: authorId,
      },
      { content: "A letter that published", id: publishedId, updatedAt, userId: authorId },
    ]);
    await db.insert(post).values({
      content: "A comment the check held back",
      id: heldCommentId,
      parentId: publishedId,
      status: "HELD",
      updatedAt,
      userId: authorId,
    });

    try {
      const author = await callerFor(authorId);
      const reader = await callerFor(readerId);
      const anonymous = createCaller(null);

      await Promise.all(
        [author, reader, anonymous].map(async (caller) => {
          const { posts } = await caller.post.getFeed({ userId: authorId });
          assert.deepEqual(
            posts.map((row) => row.id),
            [publishedId],
          );
        }),
      );

      const { post: own } = await author.post.getPost({ postId: heldId });
      assert.equal(own.id, heldId);
      assert.equal(Object.hasOwn(own, "moderationNote"), false);
      assert.equal(Object.hasOwn(own, "status"), false);

      await Promise.all(
        [reader, anonymous].map(async (caller) => {
          await assert.rejects(
            caller.post.getPost({ postId: heldId }),
            (error) => error instanceof ORPCError && error.code === "NOT_FOUND",
          );
        }),
      );

      const { post: authorView } = await author.post.getPost({ postId: publishedId });
      assert.deepEqual(
        authorView.comments.map((comment) => comment.id),
        [heldCommentId],
      );

      const { post: readerView } = await reader.post.getPost({ postId: publishedId });
      assert.deepEqual(readerView.comments, []);
    } finally {
      await db.delete(post).where(inArray(post.id, [heldCommentId, heldId, publishedId]));
      await db.delete(user).where(inArray(user.id, [authorId, readerId]));
    }
  },
);

test("createPost stores the status but never tells the writer", { skip: dbSuiteSkip }, async () => {
  const writerId = randomUUID();
  await db.insert(user).values({ displayName: "Writer", id: writerId });

  try {
    const writer = await callerFor(writerId);

    const { post: created } = await writer.post.createPost({
      content: "A perfectly ordinary love letter",
    });

    assert.ok(created);
    assert.equal(Object.hasOwn(created, "status"), false);

    const stored = await db.query.post.findFirst({
      columns: { status: true },
      where: { id: created.id },
    });

    assert.equal(stored?.status, "PUBLISHED");

    await db.delete(post).where(inArray(post.id, [created.id]));
  } finally {
    await db.delete(user).where(inArray(user.id, [writerId]));
  }
});
