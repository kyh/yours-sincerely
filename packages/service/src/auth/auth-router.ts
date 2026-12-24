import { ANONYMOUS_DISPLAY_NAME } from "@repo/contract/user/user-display";
import type { Db } from "@repo/db/drizzle-client";
import { token as tokenTable, user } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { Resend } from "resend";

import { env, EMAIL_MODE } from "../env.ts";
import { os, requireUser } from "../orpc.ts";
import { rethrowPgError, UNIQUE_VIOLATION } from "../pg-error.ts";
import { enforceRateLimits, rateLimitEmailKey, rateLimitIpKey } from "../rate-limit/rate-limit.ts";
import { refuseIfDisabled } from "./auth-utils.ts";
import { findUserByEmail, isEmailTaken } from "./email-identity.ts";
import { burnResetTokens, sendPasswordReset } from "./password-reset.ts";
import {
  createResetEmailSender,
  createResetLogSender,
  hashResetToken,
} from "./password-reset-core.ts";
import {
  clearSession,
  createPasswordHash,
  createPushCleanupCapability,
  setSession,
  validatePassword,
} from "./session.ts";
import { toViewer } from "./session-user.ts";

const revokeUserSessions = async (db: Pick<Db, "update">, userId: string) => {
  const [updated] = await db
    .update(user)
    .set({ sessionEpoch: sql`${user.sessionEpoch} + 1` })
    .where(eq(user.id, userId))
    .returning({ sessionEpoch: user.sessionEpoch });

  if (!updated) {
    throw new ORPCError("INTERNAL_SERVER_ERROR", { message: "Unable to revoke sessions" });
  }

  return updated.sessionEpoch;
};

const authed = os.auth.use(requireUser);

export const authRouter = {
  requestPasswordReset: os.auth.requestPasswordReset.handler(async ({ context, input }) => {
    if (EMAIL_MODE.kind === "off") {
      throw new ORPCError("PRECONDITION_FAILED", {
        message: "This site can't send email right now, so a password can't be reset by email.",
      });
    }

    await enforceRateLimits(context.db, [
      { key: rateLimitEmailKey(input.email), name: "passwordResetPerEmail" },
      { key: rateLimitIpKey(context.clientIp), name: "passwordResetPerIp" },
    ]);

    await sendPasswordReset(context.db, {
      address: input.email,
      appUrl: env.RESET_LINK_ORIGIN,
      send:
        EMAIL_MODE.kind === "resend"
          ? createResetEmailSender(new Resend(EMAIL_MODE.apiKey).emails)
          : createResetLogSender(console.info),
    });

    return { success: true };
  }),
  setPassword: os.auth.setPassword.handler(async ({ context, input }) => {
    const now = new Date().toISOString();

    const redeemed = await context.db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(tokenTable)
        .set({ usedAt: now })
        .where(
          and(
            eq(tokenTable.token, hashResetToken(input.token)),
            eq(tokenTable.type, "RESET_PASSWORD"),
            isNull(tokenTable.usedAt),
            gt(tokenTable.expiresAt, now),
          ),
        )
        .returning({ userId: tokenTable.userId });

      if (!claimed) {
        throw new ORPCError("BAD_REQUEST", { message: "Invalid or expired reset token" });
      }

      const passwordHash = await createPasswordHash(input.password);
      await tx.update(user).set({ passwordHash }).where(eq(user.id, claimed.userId));

      const sessionEpoch = await revokeUserSessions(tx, claimed.userId);
      await burnResetTokens(tx, claimed.userId);

      return { sessionEpoch, userId: claimed.userId };
    });

    await setSession(redeemed.userId, redeemed.sessionEpoch);

    return { success: true };
  }),
  signInWithPassword: os.auth.signInWithPassword.handler(async ({ context, input }) => {
    await enforceRateLimits(context.db, [
      { key: rateLimitEmailKey(input.email), name: "signInPerEmail" },
      { key: rateLimitIpKey(context.clientIp), name: "signInPerIp" },
    ]);

    const existingUser = await findUserByEmail(context.db, input.email);

    if (
      existingUser === undefined ||
      existingUser.passwordHash === undefined ||
      existingUser.passwordHash === null ||
      existingUser.passwordHash === ""
    ) {
      throw new ORPCError("UNAUTHORIZED", { message: "Invalid email or password" });
    }

    const isValid = await validatePassword(input.password, existingUser.passwordHash);

    if (!isValid) {
      throw new ORPCError("UNAUTHORIZED", { message: "Invalid email or password" });
    }

    refuseIfDisabled(existingUser);

    await setSession(existingUser.id, existingUser.sessionEpoch);

    return {
      user: toViewer(existingUser),
    };
  }),
  /** Normal sign-out: clears this device's cookie only. Correct semantic. */
  signOut: authed.signOut.handler(async () => {
    await clearSession();

    return { user: null };
  }),
  /**
   * Revoke every session for this account, on every device — including any
   * cookie an attacker captured. Logs out the calling device too.
   */
  signOutEverywhere: authed.signOutEverywhere.handler(async ({ context }) => {
    await revokeUserSessions(context.db, context.user.id);
    await clearSession();

    return { user: null };
  }),
  signUp: os.auth.signUp.handler(async ({ context, input }) => {
    await enforceRateLimits(context.db, [
      { key: rateLimitIpKey(context.clientIp), name: "signUpPerIp" },
    ]);

    refuseIfDisabled(context.user);

    if (await isEmailTaken(context.db, input.email)) {
      throw new ORPCError("CONFLICT", { message: "User already registered" });
    }

    if (context.user?.email !== null && context.user?.email !== undefined) {
      throw new ORPCError("CONFLICT", { message: "Current user is already registered" });
    }

    const passwordHash = await createPasswordHash(input.password);

    const [newUser] = await rethrowPgError(
      context.user
        ? context.db
            .update(user)
            .set({ email: input.email, passwordHash })
            .where(and(eq(user.id, context.user.id), isNull(user.email)))
            .returning()
        : context.db
            .insert(user)
            .values({
              displayName: ANONYMOUS_DISPLAY_NAME,
              email: input.email,
              passwordHash,
            })
            .returning(),
      UNIQUE_VIOLATION,
      () => new ORPCError("CONFLICT", { message: "User already registered" }),
    );

    if (!newUser) {
      throw new ORPCError("CONFLICT", { message: "Current user is already registered" });
    }

    await setSession(newUser.id, newUser.sessionEpoch);

    return {
      user: toViewer(newUser),
    };
  }),
  workspace: os.auth.workspace.handler(({ context }) => ({
    pushCleanupCapability:
      context.user === null ? null : createPushCleanupCapability(context.user.id),
    user: context.user === null ? null : toViewer(context.user),
  })),
};
