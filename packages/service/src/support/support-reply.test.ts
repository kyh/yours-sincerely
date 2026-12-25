import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { block, post, user } from "@repo/db/drizzle-schema";

import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { callerFor } from "../test-support/router-caller.test-utils.ts";
import { postSupportReply } from "./support-reply.ts";

after(async () => {
  await db.$client.end();
});

const REPLY = "A reply with crisis support";

const createFixture = async () => {
  const writerId = randomUUID();
  const responderId = randomUUID();
  const updatedAt = new Date().toISOString();

  const heldLetter = { content: "A held letter", id: randomUUID(), userId: writerId };
  const nextLetter = { content: "The next letter", id: randomUUID(), userId: writerId };
  const ownLetter = { content: "The responder's own", id: randomUUID(), userId: responderId };

  await db.insert(user).values([
    { displayName: "Writer", id: writerId },
    { displayName: "Responder", id: responderId },
  ]);
  await db.insert(post).values([
    { ...heldLetter, status: "HELD", updatedAt },
    { ...nextLetter, updatedAt },
    { ...ownLetter, updatedAt },
  ]);

  const cleanup = async () => {
    await db.delete(block).where(inArray(block.blockerId, [writerId, responderId]));
    await db.delete(post).where(inArray(post.userId, [writerId, responderId]));
    await db.delete(user).where(inArray(user.id, [writerId, responderId]));
  };

  return { cleanup, heldLetter, nextLetter, ownLetter, responderId, writerId };
};

test(
  "the reply reaches the writer, even under a held letter, and only once a day",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const { heldLetter, nextLetter, responderId, writerId } = fixture;
      const reply = await postSupportReply(db, heldLetter, responderId, REPLY);
      assert.ok(reply);
      assert.equal(reply.actorName, "Responder");

      const writer = await callerFor(writerId);
      const { post: seen } = await writer.post.getPost({ postId: heldLetter.id });
      assert.deepEqual(
        seen.comments.map((comment) => [comment.content, comment.createdBy, comment.userId]),
        [[REPLY, "Responder", responderId]],
      );

      const { notifications } = await writer.notification.list({});
      assert.deepEqual(
        notifications.map((row) => [row.commentId, row.postId, row.preview]),
        [[reply.id, heldLetter.id, REPLY]],
      );

      assert.equal(await postSupportReply(db, nextLetter, responderId, REPLY), null);
    } finally {
      await fixture.cleanup();
    }
  },
);

test(
  "the responder's own letter and a writer who blocked them get no reply",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const { nextLetter, ownLetter, responderId, writerId } = fixture;
      assert.equal(await postSupportReply(db, ownLetter, responderId, REPLY), null);

      await db.insert(block).values({ blockerId: writerId, blockingId: responderId });
      assert.equal(await postSupportReply(db, nextLetter, responderId, REPLY), null);
    } finally {
      await fixture.cleanup();
    }
  },
);
