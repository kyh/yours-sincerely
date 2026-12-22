import { and, eq } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { flag, post } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import type { ModerationEvent } from "./moderation-state.ts";
import { nextModerationState } from "./moderation-state.ts";

/**
 * Applies one moderation event to a stored letter, under a row lock so two
 * reports or two admins cannot interleave. The transition itself is
 * `nextModerationState`; this adds what the event does to the letter's reports:
 *
 * - `adminRestored` judges every report on it unfounded. They stop counting
 *   (the `Flag_countsTowardHide` update trigger takes them off `flagCount`), so
 *   only new reports can hold it again, and `082-moderation-sync.sql` never
 *   re-holds it.
 * - `adminHid` closes the open reports as upheld and leaves them counting.
 *
 * Answers the letter's status after the event.
 */
export const applyModeration = async (database: Db, postId: string, event: ModerationEvent) =>
  await database.transaction(async (tx) => {
    const [current] = await tx
      .select({
        flagCount: post.flagCount,
        heldBy: post.heldBy,
        moderationNote: post.moderationNote,
        status: post.status,
      })
      .from(post)
      .where(eq(post.id, postId))
      .for("update");

    if (current === undefined) {
      throw new ORPCError("NOT_FOUND", { message: "Post not found" });
    }

    const next = nextModerationState(current, event);

    if (next !== null) {
      await tx.update(post).set(next).where(eq(post.id, postId));
    }

    if (event.kind === "adminRestored") {
      await tx
        .update(flag)
        .set({ countsTowardHide: false, resolved: true })
        .where(eq(flag.postId, postId));
    } else if (event.kind === "adminHid") {
      await tx
        .update(flag)
        .set({ resolved: true })
        .where(and(eq(flag.postId, postId), eq(flag.resolved, false)));
    }

    return next?.status ?? current.status;
  });

/** After a flag is written: holds the letter if its counting flags now pass
    the threshold. A missing letter is the flag router's NOT_FOUND to raise. */
export const holdIfReported = async (database: Db, postId: string) =>
  await applyModeration(database, postId, { kind: "reported" });
