import { ADMIN_PAGE_SIZE } from "@repo/contract/admin/admin-schema";
import { and, desc, eq, ilike, inArray, or, sql } from "@repo/db";
import { flag, post, user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import type { ORPCContext } from "../orpc.ts";
import { os, requireAdmin } from "../orpc.ts";
import { FLAG_HIDE_THRESHOLD } from "../post/post-utils.ts";

const admin = os.admin.use(requireAdmin);

const pageWindow = (page: number) => ({
  limit: ADMIN_PAGE_SIZE + 1,
  offset: page * ADMIN_PAGE_SIZE,
});

const toPage = <T>(rows: T[]) => ({
  hasMore: rows.length > ADMIN_PAGE_SIZE,
  rows: rows.slice(0, ADMIN_PAGE_SIZE),
});

const containing = (query: string) => `%${query.replaceAll(/[\\%_]/gu, String.raw`\$&`)}%`;

const adminPostColumns = {
  authorDisabled: sql<boolean>`coalesce(${user.disabled}, false)`,
  authorIsAdmin: sql<boolean>`${user.role} = 'ADMIN'`,
  commentCount: post.commentCount,
  content: post.content,
  createdAt: post.createdAt,
  createdBy: post.createdBy,
  flagCount: post.flagCount,
  hidden: sql<boolean>`${post.flagCount} > ${FLAG_HIDE_THRESHOLD}`,
  permalinkHidden: sql<boolean>`coalesce((SELECT parent."flagCount" FROM ${post} parent WHERE parent."id" = ${post.parentId}), ${post.flagCount}) > ${FLAG_HIDE_THRESHOLD}`,
  id: post.id,
  likeCount: post.likeCount,
  parentId: post.parentId,
  userId: post.userId,
};

const selectAdminPosts = (context: ORPCContext) =>
  context.db.select(adminPostColumns).from(post).innerJoin(user, eq(user.id, post.userId));

const findTarget = async (context: ORPCContext, userId: string) => {
  const target = await context.db.query.user.findFirst({
    columns: { id: true, role: true },
    where: { id: userId },
  });

  if (!target) {
    throw new ORPCError("NOT_FOUND", { message: "User not found" });
  }

  return target;
};

export const adminRouter = {
  banUser: admin.banUser.handler(async ({ context, input }) => {
    const target = await findTarget(context, input.userId);

    if (target.id === context.user.id) {
      throw new ORPCError("BAD_REQUEST", { message: "You can't ban yourself" });
    }

    if (target.role === "ADMIN") {
      throw new ORPCError("FORBIDDEN", { message: "Admins can't be banned" });
    }

    return await context.db.transaction(async (tx) => {
      await tx.update(user).set({ disabled: true }).where(eq(user.id, target.id));

      const deleted = input.deletePosts
        ? await tx.delete(post).where(eq(post.userId, target.id)).returning({ id: post.id })
        : [];

      return { deletedPostCount: deleted.length, user: { disabled: true, id: target.id } };
    });
  }),

  deletePost: admin.deletePost.handler(async ({ context, input }) => {
    const [deleted] = await context.db
      .delete(post)
      .where(eq(post.id, input.postId))
      .returning({ id: post.id });

    if (deleted === undefined) {
      throw new ORPCError("NOT_FOUND", { message: "Post not found" });
    }

    return { post: deleted };
  }),

  listPosts: admin.listPosts.handler(async ({ context, input }) => {
    const { limit, offset } = pageWindow(input.page);

    const rows = await selectAdminPosts(context)
      .where(
        and(
          input.userId === undefined ? undefined : eq(post.userId, input.userId),
          input.query === undefined ? undefined : ilike(post.content, containing(input.query)),
        ),
      )
      .orderBy(desc(post.createdAt), desc(post.id))
      .limit(limit)
      .offset(offset);

    const { hasMore, rows: posts } = toPage(rows);

    return { hasMore, posts };
  }),

  /** One entry per reported letter, newest report first, carrying every report
      on it in the asked-for state. */
  listReports: admin.listReports.handler(async ({ context, input }) => {
    const { limit, offset } = pageWindow(input.page);
    const resolved = input.status === "resolved";

    const grouped = await context.db
      .select({ postId: flag.postId })
      .from(flag)
      .where(eq(flag.resolved, resolved))
      .groupBy(flag.postId)
      .orderBy(desc(sql`max(${flag.createdAt})`), desc(flag.postId))
      .limit(limit)
      .offset(offset);

    const { hasMore, rows } = toPage(grouped);
    const postIds = rows.map((row) => row.postId);

    if (postIds.length === 0) {
      return { hasMore, reportedPosts: [] };
    }

    const [posts, reports] = await Promise.all([
      selectAdminPosts(context).where(inArray(post.id, postIds)),
      context.db
        .select({
          comment: flag.comment,
          countsTowardHide: flag.countsTowardHide,
          createdAt: flag.createdAt,
          postId: flag.postId,
          reporterId: flag.userId,
          reporterName: user.displayName,
          resolved: flag.resolved,
        })
        .from(flag)
        .innerJoin(user, eq(user.id, flag.userId))
        .where(and(inArray(flag.postId, postIds), eq(flag.resolved, resolved)))
        .orderBy(desc(flag.createdAt)),
    ]);

    const postsById = new Map(posts.map((row) => [row.id, row]));

    const reportedPosts = postIds.flatMap((postId) => {
      const reportedPost = postsById.get(postId);

      return reportedPost === undefined
        ? []
        : [
            {
              post: reportedPost,
              reports: reports
                .filter((report) => report.postId === postId)
                .map(({ postId: _postId, ...report }) => report),
            },
          ];
    });

    return { hasMore, reportedPosts };
  }),

  listUsers: admin.listUsers.handler(async ({ context, input }) => {
    const { limit, offset } = pageWindow(input.page);

    const rows = await context.db
      .select({
        createdAt: user.createdAt,
        disabled: sql<boolean>`coalesce(${user.disabled}, false)`,
        displayName: user.displayName,
        email: user.email,
        id: user.id,
        isAdmin: sql<boolean>`${user.role} = 'ADMIN'`,
        postCount: sql<number>`(SELECT count(*)::int FROM ${post} WHERE ${post.userId} = ${user.id})`,
      })
      .from(user)
      .where(
        and(
          input.bannedOnly ? eq(user.disabled, true) : undefined,
          input.query === undefined
            ? undefined
            : or(
                eq(user.id, input.query),
                ilike(user.displayName, containing(input.query)),
                ilike(user.email, containing(input.query)),
              ),
        ),
      )
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(limit)
      .offset(offset);

    const { hasMore, rows: users } = toPage(rows);

    return { hasMore, users };
  }),

  overview: admin.overview.handler(async ({ context }) => {
    const [userCount, bannedUserCount, postCount, openReportCount] = await Promise.all([
      context.db.$count(user),
      context.db.$count(user, eq(user.disabled, true)),
      context.db.$count(post),
      context.db.$count(flag, eq(flag.resolved, false)),
    ]);

    return { bannedUserCount, openReportCount, postCount, userCount };
  }),

  /** Dismissing judges the reports unfounded, so they stop counting toward
      auto-hide too: the `Flag_countsTowardHide` update trigger takes them off
      `Post.flagCount`, and a letter they hid comes back. */
  resolveReports: admin.resolveReports.handler(async ({ context, input }) => {
    const resolved = await context.db
      .update(flag)
      .set({ countsTowardHide: false, resolved: true })
      .where(and(eq(flag.postId, input.postId), eq(flag.resolved, false)))
      .returning({ postId: flag.postId });

    return { resolvedCount: resolved.length };
  }),

  unbanUser: admin.unbanUser.handler(async ({ context, input }) => {
    const target = await findTarget(context, input.userId);

    await context.db.update(user).set({ disabled: false }).where(eq(user.id, target.id));

    return { user: { disabled: false, id: target.id } };
  }),
};
