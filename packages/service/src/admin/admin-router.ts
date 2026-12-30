import { ADMIN_PAGE_SIZE } from "@repo/contract/admin/admin-schema";
import { and, desc, eq, exists, gt, ilike, inArray, ne, or, sql } from "@repo/db";
import { flag, post, user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import type { ORPCContext } from "../orpc.ts";
import { os, requireAdmin } from "../orpc.ts";
import { afterResponse } from "../after-response.ts";
import { applyModeration } from "../moderation/apply-moderation.ts";
import { describeHiddenPost } from "../moderation/moderation.ts";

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
  heldBy: post.heldBy,
  hidden: sql<boolean>`${post.status} <> 'PUBLISHED'`,
  permalinkHidden: sql<boolean>`coalesce((SELECT parent."status" FROM ${post} parent WHERE parent."id" = ${post.parentId}), ${post.status}) <> 'PUBLISHED'`,
  id: post.id,
  likeCount: post.likeCount,
  moderationNote: post.moderationNote,
  parentId: post.parentId,
  status: post.status,
  userId: post.userId,
};

const openReportOn = (database: ORPCContext["db"]) =>
  exists(
    database
      .select({ open: sql`1` })
      .from(flag)
      .where(and(eq(flag.postId, post.id), eq(flag.resolved, false))),
  );

const pendingReview = (database: ORPCContext["db"]) =>
  or(eq(post.status, "HELD"), and(ne(post.status, "HIDDEN"), openReportOn(database)));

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

const reviewFilter = (
  database: ORPCContext["db"],
  input: { postId?: string | undefined; queue: string },
) => {
  if (input.postId !== undefined) {
    return eq(post.id, input.postId);
  }

  return input.queue === "pending" ? pendingReview(database) : eq(post.status, "HIDDEN");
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

  dismissReports: admin.dismissReports.handler(async ({ context, input }) => ({
    post: {
      status: await applyModeration(
        context.db,
        input.postId,
        { kind: "adminDismissed" },
        async (tx) => {
          const [unread] = await tx
            .select({ postId: flag.postId })
            .from(flag)
            .where(
              and(
                eq(flag.postId, input.postId),
                eq(flag.resolved, false),
                gt(flag.updatedAt, input.reportsSeenAt),
              ),
            )
            .limit(1);

          if (unread) {
            throw new ORPCError("CONFLICT", {
              message: "A new report came in. Read it before dismissing.",
            });
          }
        },
      ),
    },
  })),

  hidePost: admin.hidePost.handler(async ({ context, input }) => {
    const status = await applyModeration(context.db, input.postId, { kind: "adminHid" });

    await afterResponse(async () => {
      await describeHiddenPost(context.db, input.postId);
    });

    return { post: { status } };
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

  /** The review queue, newest activity first: each letter with every report on
      it, open or closed, so the admin sees the whole story. */
  listReview: admin.listReview.handler(async ({ context, input }) => {
    const { limit, offset } = pageWindow(input.page);
    const latestReport = sql`(SELECT max(${flag.createdAt}) FROM ${flag} WHERE ${flag.postId} = ${post.id})`;

    const rows = await selectAdminPosts(context)
      .where(reviewFilter(context.db, input))
      .orderBy(desc(sql`greatest(${post.updatedAt}, ${latestReport})`), desc(post.id))
      .limit(limit)
      .offset(offset);

    const { hasMore, rows: posts } = toPage(rows);
    const postIds = posts.map((row) => row.id);

    const reports =
      postIds.length === 0
        ? []
        : await context.db
            .select({
              comment: flag.comment,
              contactEmail: flag.contactEmail,
              countsTowardHide: flag.countsTowardHide,
              createdAt: flag.createdAt,
              postId: flag.postId,
              reason: flag.reason,
              reporterId: flag.userId,
              reporterName: user.displayName,
              resolved: flag.resolved,
              updatedAt: flag.updatedAt,
            })
            .from(flag)
            .innerJoin(user, eq(user.id, flag.userId))
            .where(inArray(flag.postId, postIds))
            .orderBy(desc(flag.createdAt));

    const items = posts.map((reviewed) => ({
      post: reviewed,
      reports: reports
        .filter((report) => report.postId === reviewed.id)
        .map(({ postId: _postId, ...report }) => report),
    }));

    return { hasMore, items };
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
    const [userCount, bannedUserCount, postCount, reviewCount] = await Promise.all([
      context.db.$count(user),
      context.db.$count(user, eq(user.disabled, true)),
      context.db.$count(post),
      context.db.$count(post, pendingReview(context.db)),
    ]);

    return { bannedUserCount, postCount, reviewCount, userCount };
  }),

  restorePost: admin.restorePost.handler(async ({ context, input }) => ({
    post: { status: await applyModeration(context.db, input.postId, { kind: "adminRestored" }) },
  })),

  unbanUser: admin.unbanUser.handler(async ({ context, input }) => {
    const target = await findTarget(context, input.userId);

    await context.db.update(user).set({ disabled: false }).where(eq(user.id, target.id));

    return { user: { disabled: false, id: target.id } };
  }),
};
