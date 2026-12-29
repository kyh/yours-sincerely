import { resolveDisplayName } from "@repo/contract/user/user-display";
import { user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import type { ORPCContext } from "../orpc.ts";
import { enforceRateLimits, rateLimitIpKey } from "../rate-limit/rate-limit.ts";
import { setSession } from "./session.ts";

/**
 * Refuses a banned account (`User.disabled`, set by `admin.banUser`). Every
 * write that names its author, sign-in and sign-up call it. A ban keeps the
 * session on purpose: signed out, the same person would just mint a fresh
 * anonymous identity on their next letter.
 */
export const refuseIfDisabled = (account: { disabled: boolean | null } | null | undefined) => {
  if (account?.disabled === true) {
    throw new ORPCError("FORBIDDEN", { message: "Your account has been disabled" });
  }
};

export const createUserIfNotExists = async (context: ORPCContext, displayName?: string) => {
  refuseIfDisabled(context.user);

  let userId = context.user?.id;

  if (userId === undefined || userId === "") {
    await enforceRateLimits(context.db, [
      { key: rateLimitIpKey(context.clientIp), name: "anonymousIdentityPerIp" },
    ]);

    const [userData] = await context.db
      .insert(user)
      .values({
        displayName: resolveDisplayName(displayName),
      })
      .returning();

    if (!userData) {
      throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Failed to create user" });
    }

    userId = userData.id;

    await setSession(userId, userData.sessionEpoch);
  }

  return userId;
};
