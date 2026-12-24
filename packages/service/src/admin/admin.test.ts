import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { flag, post, user } from "@repo/db/drizzle-schema";

import { callerFor } from "../test-support/router-caller.test-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";

after(async () => {
  await db.$client.end();
});

const createFixture = async () => {
  const adminId = randomUUID();
  const authorId = randomUUID();
  const reporterId = randomUUID();
  const userIds = [adminId, authorId, reporterId];
  const letterId = randomUUID();
  const updatedAt = new Date().toISOString();

  await db.insert(user).values([
    { displayName: "Admin", id: adminId, role: "ADMIN" },
    { displayName: `Author ${authorId}`, id: authorId },
    { displayName: "Reporter", id: reporterId },
  ]);
  await db.insert(post).values({
    content: "A letter written by the author, long enough to satisfy the content floor.",
    createdBy: "Author",
    id: letterId,
    updatedAt,
    userId: authorId,
  });
  await db
    .insert(flag)
    .values({ comment: "spam", postId: letterId, updatedAt, userId: reporterId });

  const [adminCaller, authorCaller] = await Promise.all([callerFor(adminId), callerFor(authorId)]);

  const cleanup = async () => {
    await db.delete(flag).where(inArray(flag.userId, userIds));
    await db.delete(post).where(inArray(post.userId, userIds));
    await db.delete(user).where(inArray(user.id, userIds));
  };

  return { adminCaller, adminId, authorCaller, authorId, cleanup, letterId };
};

test(
  "a report puts a showing letter in the pending queue until it is reviewed",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const pending = await fixture.adminCaller.admin.listReview({ queue: "pending" });
      const entry = pending.items.find((row) => row.post.id === fixture.letterId);
      assert.ok(entry);
      assert.deepEqual(
        [entry.post.userId, entry.post.status, entry.post.hidden],
        [fixture.authorId, "PUBLISHED", false],
      );
      assert.deepEqual(
        entry.reports.map((report) => [report.comment, report.reporterName, report.resolved]),
        [["spam", "Reporter", false]],
      );

      const seen = { postId: fixture.letterId, reportsSeenAt: entry.reports[0]?.updatedAt ?? "" };
      const reporters = await registeredReporters(1);
      const [late] = reporters.callers;
      assert.ok(late);

      try {
        await late.flag.createFlag({ postId: fixture.letterId });

        await assert.rejects(fixture.adminCaller.admin.dismissReports(seen), { code: "CONFLICT" });

        const reloaded = await fixture.adminCaller.admin.listReview({ queue: "pending" });

        const latest = reloaded.items
          .find((row) => row.post.id === fixture.letterId)
          ?.reports.map((report) => report.updatedAt)
          .toSorted()
          .at(-1);

        assert.deepEqual(
          await fixture.adminCaller.admin.dismissReports({ ...seen, reportsSeenAt: latest ?? "" }),
          { post: { status: "PUBLISHED" } },
        );

        const reviewed = await fixture.adminCaller.admin.listReview({ queue: "pending" });
        assert.ok(reviewed.items.every((row) => row.post.id !== fixture.letterId));

        const linked = await fixture.adminCaller.admin.listReview({ postId: fixture.letterId });
        assert.deepEqual(
          linked.items.map((row) => [row.post.id, row.reports.map((report) => report.resolved)]),
          [[fixture.letterId, [true, true]]],
        );
      } finally {
        await reporters.cleanup();
      }
    } finally {
      await fixture.cleanup();
    }
  },
);

test("users and posts can be searched", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const { users } = await fixture.adminCaller.admin.listUsers({ query: fixture.authorId });
    assert.deepEqual(
      users.map((row) => [row.id, row.postCount, row.disabled, row.isAdmin]),
      [[fixture.authorId, 1, false, false]],
    );

    const { posts } = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
    assert.deepEqual(
      posts.map((row) => row.id),
      [fixture.letterId],
    );
  } finally {
    await fixture.cleanup();
  }
});

test("a banned writer can't write until they are unbanned", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  const letter = {
    content: "Another letter from the same writer, long enough to pass the content floor.",
  };

  try {
    const banned = await fixture.adminCaller.admin.banUser({ userId: fixture.authorId });
    assert.deepEqual(banned, {
      deletedPostCount: 0,
      user: { disabled: true, id: fixture.authorId },
    });

    const bannedCaller = await callerFor(fixture.authorId);
    await assert.rejects(bannedCaller.post.createPost(letter), { code: "FORBIDDEN" });

    const listed = await fixture.adminCaller.admin.listUsers({ bannedOnly: true });
    assert.ok(listed.users.some((row) => row.id === fixture.authorId));

    await fixture.adminCaller.admin.unbanUser({ userId: fixture.authorId });

    const restored = await callerFor(fixture.authorId);
    const { post: created } = await restored.post.createPost(letter);
    assert.equal(created?.userId, fixture.authorId);
  } finally {
    await fixture.cleanup();
  }
});

test("a ban can take the writer's letters with it", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const { deletedPostCount } = await fixture.adminCaller.admin.banUser({
      deletePosts: true,
      userId: fixture.authorId,
    });

    assert.equal(deletedPostCount, 1);

    const remaining = await db.select().from(post).where(eq(post.userId, fixture.authorId));
    assert.equal(remaining.length, 0);
  } finally {
    await fixture.cleanup();
  }
});

test("an admin can't ban themselves or another admin", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    await assert.rejects(fixture.adminCaller.admin.banUser({ userId: fixture.adminId }), {
      code: "BAD_REQUEST",
    });

    await db.update(user).set({ role: "ADMIN" }).where(eq(user.id, fixture.authorId));
    await assert.rejects(fixture.adminCaller.admin.banUser({ userId: fixture.authorId }), {
      code: "FORBIDDEN",
    });
  } finally {
    await fixture.cleanup();
  }
});

test("an admin can delete anyone's letter", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    await fixture.adminCaller.admin.deletePost({ postId: fixture.letterId });
    await assert.rejects(fixture.adminCaller.admin.deletePost({ postId: fixture.letterId }), {
      code: "NOT_FOUND",
    });
  } finally {
    await fixture.cleanup();
  }
});

test("the dashboard is closed to everyone else", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    await assert.rejects(fixture.authorCaller.admin.overview(), { code: "FORBIDDEN" });

    const overview = await fixture.adminCaller.admin.overview();
    assert.ok(overview.userCount >= 3);
    assert.ok(overview.reviewCount >= 1);
  } finally {
    await fixture.cleanup();
  }
});

const registeredReporters = async (count: number) => {
  const ids = Array.from({ length: count }, () => randomUUID());

  await db
    .insert(user)
    .values(ids.map((id) => ({ displayName: "Registered", email: `${id}@example.test`, id })));

  const callers = await Promise.all(ids.map(async (id) => await callerFor(id)));

  const cleanup = async () => {
    await db.delete(flag).where(inArray(flag.userId, ids));
    await db.delete(user).where(inArray(user.id, ids));
  };

  return { callers, cleanup };
};

test(
  "reports past the threshold hold a letter, and restoring it is a fresh start",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();
    const reporters = await registeredReporters(5);
    const [late, ...first] = reporters.callers;
    assert.ok(late);

    try {
      await Promise.all(
        first.map(async (caller) => await caller.flag.createFlag({ postId: fixture.letterId })),
      );

      const { posts } = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
      assert.deepEqual(
        posts.map((row) => [row.flagCount, row.status, row.heldBy, row.hidden]),
        [[4, "HELD", "REPORTS", true]],
      );

      const { post: forAuthor } = await fixture.authorCaller.post.getPost({
        postId: fixture.letterId,
      });

      assert.equal(forAuthor.id, fixture.letterId);

      await assert.rejects(late.post.getPost({ postId: fixture.letterId }), { code: "NOT_FOUND" });

      const pending = await fixture.adminCaller.admin.listReview({ queue: "pending" });
      const entry = pending.items.find((row) => row.post.id === fixture.letterId);
      assert.equal(entry?.reports.length, 5);

      await fixture.adminCaller.admin.restorePost({ postId: fixture.letterId });

      const restored = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
      assert.deepEqual(
        restored.posts.map((row) => [row.flagCount, row.status, row.heldBy, row.hidden]),
        [[0, "PUBLISHED", null, false]],
      );

      await late.flag.createFlag({ postId: fixture.letterId });

      const { post: forReader } = await late.post.getPost({ postId: fixture.letterId });
      assert.equal(forReader.id, fixture.letterId);
    } finally {
      await reporters.cleanup();
      await fixture.cleanup();
    }
  },
);

test(
  "keeping a letter hidden closes its reports and moves it to the hidden queue",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      assert.deepEqual(await fixture.adminCaller.admin.hidePost({ postId: fixture.letterId }), {
        post: { status: "HIDDEN" },
      });

      const pending = await fixture.adminCaller.admin.listReview({ queue: "pending" });
      assert.ok(pending.items.every((row) => row.post.id !== fixture.letterId));

      await assert.rejects(
        fixture.adminCaller.admin.dismissReports({
          postId: fixture.letterId,
          reportsSeenAt: new Date().toISOString(),
        }),
        { code: "CONFLICT" },
      );

      const hidden = await fixture.adminCaller.admin.listReview({ queue: "hidden" });
      const entry = hidden.items.find((row) => row.post.id === fixture.letterId);
      assert.deepEqual(
        [entry?.post.heldBy, entry?.reports.map((report) => report.resolved)],
        ["ADMIN", [true]],
      );

      const { post: forAuthor } = await fixture.authorCaller.post.getPost({
        postId: fixture.letterId,
      });

      assert.equal(forAuthor.id, fixture.letterId);

      await fixture.adminCaller.admin.restorePost({ postId: fixture.letterId });

      const { posts } = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
      assert.deepEqual(
        posts.map((row) => [row.status, row.heldBy]),
        [["PUBLISHED", null]],
      );
    } finally {
      await fixture.cleanup();
    }
  },
);

test("a letter the model held waits in the pending queue", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();
  const heldId = randomUUID();

  await db.insert(post).values({
    content: "A letter the model held, long enough to satisfy the content floor.",
    createdBy: "Author",
    heldBy: "MODEL",
    id: heldId,
    moderationNote: "harassment: insults a named person",
    status: "HELD",
    updatedAt: new Date().toISOString(),
    userId: fixture.authorId,
  });

  try {
    const pending = await fixture.adminCaller.admin.listReview({ queue: "pending" });
    const entry = pending.items.find((row) => row.post.id === heldId);
    assert.deepEqual(
      [entry?.post.heldBy, entry?.post.moderationNote, entry?.reports],
      ["MODEL", "harassment: insults a named person", []],
    );
  } finally {
    await fixture.cleanup();
  }
});

test("a hidden comment still opens on its visible letter", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();
  const commentId = randomUUID();

  await db.insert(post).values({
    content: "A comment under the letter, long enough to satisfy the content floor.",
    createdBy: "Author",
    heldBy: "REPORTS",
    id: commentId,
    parentId: fixture.letterId,
    status: "HELD",
    updatedAt: new Date().toISOString(),
    userId: fixture.authorId,
  });

  try {
    const { posts } = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
    const comment = posts.find((row) => row.id === commentId);

    assert.deepEqual([comment?.hidden, comment?.permalinkHidden], [true, false]);
  } finally {
    await db.delete(post).where(eq(post.id, commentId));
    await fixture.cleanup();
  }
});
