import { ContentFilterFinishReasonError } from "openai/error";
import { zodResponseFormat } from "openai/helpers/zod";
import { alias, and, eq, gt } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { notification, post } from "@repo/db/drizzle-schema";
import { describeNotification } from "@repo/contract/notification/notification-schema";
import type { NewCommentNotificationData } from "@repo/contract/notification/notification-schema";
import { SITE } from "@repo/contract/site/site";
import { resolveDisplayName } from "@repo/contract/user/user-display";

import { createGatewayClient, LETTER_MODEL } from "../ai/gateway.ts";
import { sendOperatorEmail } from "../email/operator-email.ts";
import { env, MODERATION_ENABLED } from "../env.ts";
import { moderationUserMessage } from "../moderation/moderation-core.ts";
import { sendPushToUser } from "../push/expo-push.ts";
import { buildSupportEmail } from "./support-email.ts";
import {
  SUPPORT_SYSTEM_PROMPT,
  supportAssessment,
  supportWriterCore,
} from "./support-reply-core.ts";

const ASSESS_TIMEOUT_MS = 20_000;

const REPLY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

interface SupportedLetter {
  content: string;
  id: string;
  userId: string;
}

const assess = async (content: string) => {
  const gateway = await createGatewayClient(ASSESS_TIMEOUT_MS);

  try {
    const completion = await gateway.chat.completions.parse({
      max_completion_tokens: 1024,
      messages: [
        { content: SUPPORT_SYSTEM_PROMPT, role: "system" },
        { content: moderationUserMessage(content), role: "user" },
      ],
      model: LETTER_MODEL,
      reasoning_effort: "low",
      response_format: zodResponseFormat(supportAssessment, "support_assessment"),
    });

    return completion.choices[0]?.message.parsed ?? null;
  } catch (error) {
    if (error instanceof ContentFilterFinishReasonError) {
      return null;
    }

    throw error;
  }
};

/**
 * Posts `content` under the letter as `responderId`, with the in-app
 * notification a reply always leaves. Answers null, and posts nothing, for the
 * responder's own letter, a writer who blocked them, or one they already
 * answered in the last day, so a run of hard letters gets one reply.
 */
export const postSupportReply = async (
  database: Db,
  letter: SupportedLetter,
  responderId: string,
  content: string,
) => {
  if (letter.userId === responderId) {
    return null;
  }

  const responder = await database.query.user.findFirst({
    columns: { displayName: true },
    where: { id: responderId },
  });

  if (responder === undefined) {
    throw new Error("SUPPORT_REPLY_USER_ID names no user");
  }

  const actorName = resolveDisplayName(responder.displayName);

  return await database.transaction(async (tx) => {
    const blocked = await tx.query.block.findFirst({
      columns: { blockerId: true },
      where: { blockerId: letter.userId, blockingId: responderId },
    });

    const answered = alias(post, "answered");

    const recent = await tx
      .select({ id: post.id })
      .from(post)
      .innerJoin(answered, eq(answered.id, post.parentId))
      .where(
        and(
          eq(post.userId, responderId),
          eq(answered.userId, letter.userId),
          gt(post.createdAt, new Date(Date.now() - REPLY_COOLDOWN_MS).toISOString()),
        ),
      )
      .limit(1);

    if (blocked !== undefined || recent.length > 0) {
      return null;
    }

    const [reply] = await tx
      .insert(post)
      .values({ content, createdBy: actorName, parentId: letter.id, userId: responderId })
      .returning({ id: post.id });

    if (reply === undefined) {
      throw new Error("support reply was not stored");
    }

    await tx.insert(notification).values({
      actorName,
      commentId: reply.id,
      kind: "COMMENT",
      postId: letter.id,
      userId: letter.userId,
    });

    return { actorName, id: reply.id };
  });
};

/** Crisis support for a stored letter: see `supportWriterCore`. Off unless
    `SUPPORT_REPLY_USER_ID` names the account that answers. Never throws. */
export const supportWriter = async (database: Db, letter: SupportedLetter) => {
  const responderId = env.SUPPORT_REPLY_USER_ID;

  if (responderId === undefined || !MODERATION_ENABLED || letter.userId === responderId) {
    return;
  }

  await supportWriterCore(letter.content, {
    alert: async (outcome) => {
      await sendOperatorEmail(
        "support-email",
        buildSupportEmail({
          content: letter.content,
          origin: env.RESET_LINK_ORIGIN,
          outcome,
          postId: letter.id,
          to: env.REPORT_EMAIL_TO,
        }),
      );
    },
    assess,
    logError: (line) => {
      console.error(line);
    },
    reply: async (content) => {
      const reply = await postSupportReply(database, letter, responderId, content);

      if (reply === null) {
        return false;
      }

      await sendPushToUser({
        body: describeNotification({ actorName: reply.actorName, kind: "COMMENT" }),
        data: {
          commentPostId: reply.id,
          parentPostId: letter.id,
        } satisfies NewCommentNotificationData,
        title: SITE.name,
        userId: letter.userId,
      });

      return true;
    },
  });
};
