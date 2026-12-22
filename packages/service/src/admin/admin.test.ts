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
  "a report shows up in the open queue and leaves it once resolved",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const open = await fixture.adminCaller.admin.listReports({ status: "open" });
      const entry = open.reportedPosts.find((row) => row.post.id === fixture.letterId);
      assert.ok(entry);
      assert.equal(entry.post.userId, fixture.authorId);
      assert.deepEqual(
        entry.reports.map((report) => [report.comment, report.reporterName]),
        [["spam", "Reporter"]],
      );

      const { resolvedCount } = await fixture.adminCaller.admin.resolveReports({
        postId: fixture.letterId,
      });

      assert.equal(resolvedCount, 1);

      const reopened = await fixture.adminCaller.admin.listReports({ status: "open" });
      assert.ok(reopened.reportedPosts.every((row) => row.post.id !== fixture.letterId));

      const resolved = await fixture.adminCaller.admin.listReports({ status: "resolved" });
      assert.ok(resolved.reportedPosts.some((row) => row.post.id === fixture.letterId));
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
    assert.ok(overview.openReportCount >= 1);
  } finally {
    await fixture.cleanup();
  }
});

test("dismissing the reports that hid a letter brings it back", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();
  const reporterIds = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  const updatedAt = new Date().toISOString();

  await db
    .insert(user)
    .values(
      reporterIds.map((id) => ({ displayName: "Registered", email: `${id}@example.test`, id })),
    );
  await db
    .insert(flag)
    .values(reporterIds.map((userId) => ({ postId: fixture.letterId, updatedAt, userId })));

  try {
    const { posts } = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
    assert.deepEqual(
      posts.map((row) => [row.flagCount, row.hidden, row.permalinkHidden]),
      [[4, true, true]],
    );

    await assert.rejects(fixture.authorCaller.post.getPost({ postId: fixture.letterId }), {
      code: "NOT_FOUND",
    });

    await fixture.adminCaller.admin.resolveReports({ postId: fixture.letterId });

    const restored = await fixture.adminCaller.admin.listPosts({ userId: fixture.authorId });
    assert.deepEqual(
      restored.posts.map((row) => [row.flagCount, row.hidden, row.permalinkHidden]),
      [[0, false, false]],
    );

    const { post: visible } = await fixture.authorCaller.post.getPost({
      postId: fixture.letterId,
    });

    assert.equal(visible.id, fixture.letterId);
  } finally {
    await db.delete(flag).where(inArray(flag.userId, reporterIds));
    await db.delete(user).where(inArray(user.id, reporterIds));
    await fixture.cleanup();
  }
});

test("a hidden comment still opens on its visible letter", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();
  const commentId = randomUUID();

  await db.insert(post).values({
    content: "A comment under the letter, long enough to satisfy the content floor.",
    createdBy: "Author",
    flagCount: 4,
    id: commentId,
    parentId: fixture.letterId,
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
