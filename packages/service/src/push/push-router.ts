import { and, eq } from "@repo/db";
import { pushToken } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import { verifyPushCleanupCapability } from "../auth/session.ts";
import { os, requireUser } from "../orpc.ts";

const authed = os.push.use(requireUser);

export const pushRouter = {
  /**
   * The token is the row's identity, so a device that signs into a second
   * account simply moves: the previous owner stops receiving pushes on it.
   * The capability must be the caller's own: a request queued across an account
   * change carries the next account's session, and the row it wrote would be
   * one the device keeps no capability for.
   */
  register: authed.register.handler(async ({ context, input }) => {
    if (verifyPushCleanupCapability(input.capability) !== context.user.id) {
      throw new ORPCError("FORBIDDEN");
    }

    const lastSeenAt = new Date().toISOString();

    await context.db
      .insert(pushToken)
      .values({
        lastSeenAt,
        platform: input.platform,
        token: input.token,
        userId: context.user.id,
      })
      .onConflictDoUpdate({
        set: { lastSeenAt, platform: input.platform, userId: context.user.id },
        target: pushToken.token,
      });

    return { success: true };
  }),

  /**
   * Public because it runs AFTER sign-out, when the device no longer has a
   * session — the capability minted while signed in is what authorizes it.
   */
  unregister: os.push.unregister.handler(async ({ context, input }) => {
    const userId = verifyPushCleanupCapability(input.capability);

    if (userId === null) {
      throw new ORPCError("UNAUTHORIZED");
    }

    await context.db
      .delete(pushToken)
      .where(and(eq(pushToken.token, input.token), eq(pushToken.userId, userId)));

    return { success: true };
  }),
};
