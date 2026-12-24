import { eq, or, sql } from "@repo/db";
import { block, flag, like, post, token, user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import { refuseIfDisabled } from "../auth/auth-utils.ts";
import { isEmailTaken } from "../auth/email-identity.ts";
import { clearSession } from "../auth/session.ts";
import { os, requireUser } from "../orpc.ts";
import { rethrowPgError, UNIQUE_VIOLATION } from "../pg-error.ts";
import { userStatsRow } from "./user-schema.ts";

const getUserStatsFn = sql.identifier("getUserStats");

const authed = os.user.use(requireUser);

export const userRouter = {
  deleteUser: authed.deleteUser.handler(async ({ context }) => {
    const userId = context.user.id;

    await context.db.transaction(async (tx) => {
      await tx.delete(post).where(eq(post.userId, userId));
      await tx.delete(like).where(eq(like.userId, userId));
      await tx.delete(flag).where(eq(flag.userId, userId));
      await tx.delete(token).where(eq(token.userId, userId));
      await tx.delete(block).where(or(eq(block.blockerId, userId), eq(block.blockingId, userId)));
      await tx.delete(user).where(eq(user.id, userId));
    });

    await clearSession();

    return { user: null };
  }),

  getUser: os.user.getUser.handler(async ({ context, input }) => {
    const response = await context.db.query.user.findFirst({
      columns: {
        displayImage: true,
        displayName: true,
        id: true,
      },
      where: { id: input.userId },
    });

    return {
      user: response,
    };
  }),

  /** Fired on profile-link HOVER, so it is far hotter than it looks.
   *
   *  It used to read the `UserStats` VIEW, which computed streaks for EVERY user
   *  with a window function over every post in the table and only then filtered
   *  to the one asked for — the predicate could not be pushed down. It now calls
   *  the `getUserStats(text)` function, which pushes the userId into the CTEs.
   *  Same columns, same numbers (characterized against the view for all users). */
  getUserStats: os.user.getUserStats.handler(async ({ context, input }) => {
    const [row] = await context.db.execute(sql`SELECT * FROM ${getUserStatsFn}(${input.userId})`);

    return {
      userStats: row === undefined ? undefined : userStatsRow.parse(row),
    };
  }),

  updateUser: authed.updateUser.handler(async ({ context, input }) => {
    refuseIfDisabled(context.user);

    const updates: Partial<typeof user.$inferInsert> = {};

    if (input.email !== undefined) {
      if (await isEmailTaken(context.db, input.email, context.user.id)) {
        throw new ORPCError("CONFLICT", { message: "Email already in use" });
      }

      updates.email = input.email;
    }

    if (input.displayName !== undefined) {
      updates.displayName = input.displayName;
    }

    const [response] = await rethrowPgError(
      context.db.update(user).set(updates).where(eq(user.id, context.user.id)).returning({
        displayImage: user.displayImage,
        displayName: user.displayName,
        email: user.email,
        id: user.id,
      }),
      UNIQUE_VIOLATION,
      () => new ORPCError("CONFLICT", { message: "Email already in use" }),
    );

    return {
      user: response,
    };
  }),
};
