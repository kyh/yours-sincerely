import { flag } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";
import { Resend } from "resend";

import { createUserIfNotExists } from "../auth/auth-utils.ts";
import { afterResponse } from "../after-response.ts";
import { deliverEmail } from "../email/email-core.ts";
import type { EmailMessage } from "../email/email-core.ts";
import { EMAIL_MODE, env } from "../env.ts";
import { recordReport } from "../moderation/apply-moderation.ts";
import { os } from "../orpc.ts";
import { FOREIGN_KEY_VIOLATION, rethrowPgError } from "../pg-error.ts";
import { enforceRateLimits, rateLimitIpKey } from "../rate-limit/rate-limit.ts";
import { buildReportEmail } from "./report-email.ts";

const postNotFound = () => new ORPCError("NOT_FOUND", { message: "Post not found" });

const sendReportEmail = async (message: EmailMessage) => {
  if (EMAIL_MODE.kind === "resend") {
    await deliverEmail(new Resend(EMAIL_MODE.apiKey).emails, message);
  } else if (EMAIL_MODE.kind === "log") {
    console.info(
      `[report-email] not sent (no RESEND_API_KEY), logged here:\n${message.text ?? ""}`,
    );
  }
};

export const flagRouter = {
  createFlag: os.flag.createFlag.handler(async ({ context, input }) => {
    const userId = await createUserIfNotExists(context);

    // WARNING: never set countsTowardHide here; the flag_counts_toward_hide trigger decides it.
    await recordReport(context.db, input.postId, async (tx) => {
      await rethrowPgError(
        tx
          .insert(flag)
          .values({
            comment: input.reason,
            postId: input.postId,
            userId,
          })
          .onConflictDoNothing(),
        FOREIGN_KEY_VIOLATION,
        postNotFound,
      );
    });

    // WARNING: return only the key; the row would tell an identity minter which identities carry moderation authority.
    return {
      flag: { postId: input.postId },
    };
  }),

  reportPost: os.flag.reportPost.handler(async ({ context, input }) => {
    const reported = await context.db.query.post.findFirst({
      columns: {
        content: true,
        createdAt: true,
        createdBy: true,
        id: true,
        userId: true,
      },
      where: { id: input.postId },
    });

    if (reported === undefined) {
      throw postNotFound();
    }

    await enforceRateLimits(context.db, [
      { key: rateLimitIpKey(context.clientIp), name: "reportPostPerIp" },
      { key: context.user?.id, name: "reportPostPerUser" },
    ]);

    const minted = context.user === null;
    const userId = await createUserIfNotExists(context);

    const report = {
      comment: input.details ?? null,
      contactEmail: input.contactEmail ?? null,
      reason: input.reason ?? null,
    };

    // WARNING: never set countsTowardHide here; the flag_counts_toward_hide trigger decides it.
    const status = await recordReport(context.db, input.postId, async (tx) => {
      await rethrowPgError(
        tx
          .insert(flag)
          .values({ ...report, postId: input.postId, userId })
          .onConflictDoUpdate({
            set: { ...report, resolved: false, updatedAt: new Date().toISOString() },
            target: [flag.postId, flag.userId],
          }),
        FOREIGN_KEY_VIOLATION,
        postNotFound,
      );
    });

    const counted = await context.db.query.post.findFirst({
      columns: { flagCount: true },
      where: { id: input.postId },
    });

    const message = buildReportEmail({
      origin: env.RESET_LINK_ORIGIN,
      post: { ...reported, flagCount: counted?.flagCount ?? 0, status },
      report: input,
      reporter: { email: context.user?.email ?? null, id: userId, minted },
      to: env.REPORT_EMAIL_TO,
    });

    await afterResponse(async () => {
      try {
        await sendReportEmail(message);
      } catch (error) {
        console.error("[report-email] failed; the report is stored in Flag", error);
      }
    });

    // WARNING: return only the key; the row would tell an identity minter which identities carry moderation authority.
    return {
      flag: { postId: input.postId },
    };
  }),
};
