import { and, desc, eq } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { moderationReview, post } from "@repo/db/drizzle-schema";

import type { Review } from "./learning-core.ts";
import { lessonFromReview } from "./learning-core.ts";
import type { ModerationState } from "./moderation-state.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const REVIEWS_READ = 200;

/**
 * When the model check went live (UTC, like `Post.createdAt`). A letter older
 * than this was never sent to the model, and hiding it does not send it now.
 */
const CHECK_LIVE_SINCE = "2026-12-24 08:00:00";

/** The latest decisions, newest first. */
export const loadReviews = async (database: Db) =>
  await database
    .select({ decision: moderationReview.decision, note: moderationReview.note })
    .from(moderationReview)
    .orderBy(desc(moderationReview.reviewedAt))
    .limit(REVIEWS_READ);

const saveReview = async (tx: Tx, postId: string, review: Review) => {
  const row = { ...review, reviewedAt: new Date().toISOString() };

  await tx
    .insert(moderationReview)
    .values({ ...row, postId })
    .onConflictDoUpdate({ set: row, target: moderationReview.postId });
};

/**
 * Records a restore, given the letter's state just before it. Only overruling a
 * hold the model judged is a lesson. Any other restore just takes back what an
 * earlier hide taught.
 */
export const recordRestore = async (tx: Tx, postId: string, before: ModerationState) => {
  const review =
    before.heldBy === "MODEL" && before.moderationNote !== null
      ? ({ decision: "SHOWN", note: before.moderationNote } satisfies Review)
      : null;

  if (review === null || lessonFromReview({ ...review, decision: "KEPT" }) === null) {
    await tx.delete(moderationReview).where(eq(moderationReview.postId, postId));
  } else {
    await saveReview(tx, postId, review);
  }
};

/**
 * Records a hide, given the letter's state just before it. With no note from the
 * model it turns around an earlier restore's lesson, if there is one; otherwise
 * `findUndescribed` picks the letter up.
 */
export const recordHide = async (tx: Tx, postId: string, before: ModerationState) => {
  const review =
    before.moderationNote === null
      ? null
      : ({ decision: "KEPT", note: before.moderationNote } satisfies Review);

  if (review !== null && lessonFromReview(review) !== null) {
    await saveReview(tx, postId, review);
  } else {
    await tx
      .update(moderationReview)
      .set({ decision: "KEPT", reviewedAt: new Date().toISOString() })
      .where(eq(moderationReview.postId, postId));
  }
};

/** The text of a hidden letter that has taught nothing yet and that the model has already been sent. */
export const findUndescribed = async (database: Db, postId: string) => {
  const found = await database.query.post.findFirst({
    columns: { content: true },
    where: { createdAt: { gte: CHECK_LIVE_SINCE }, id: postId, status: "HIDDEN" },
  });

  if (found === undefined) {
    return null;
  }

  const known = await database.$count(moderationReview, eq(moderationReview.postId, postId));

  return known === 0 ? found.content : null;
};

/**
 * Stores the model's words for a letter an admin hid, unless it was restored in
 * the meantime. A letter with no note yet shows them on its admin card too.
 */
export const saveDescription = async (database: Db, postId: string, note: string) => {
  await database.transaction(async (tx) => {
    const [hidden] = await tx
      .select({ moderationNote: post.moderationNote })
      .from(post)
      .where(and(eq(post.id, postId), eq(post.status, "HIDDEN")))
      .for("update");

    if (hidden === undefined) {
      return;
    }

    await saveReview(tx, postId, { decision: "KEPT", note });

    if (hidden.moderationNote === null) {
      await tx.update(post).set({ moderationNote: note }).where(eq(post.id, postId));
    }
  });
};
