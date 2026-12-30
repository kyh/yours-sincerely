import { and, eq } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { flag, post } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import type { ModerationEvent } from "./moderation-state.ts";
import { nextModerationState } from "./moderation-state.ts";
import { recordHide, recordRestore } from "./reviews.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const postNotFound = () => new ORPCError("NOT_FOUND", { message: "Post not found" });

/**
 * Applies one moderation event to a stored letter, under a row lock so two
 * reports or two admins cannot interleave. The transition itself is
 * `nextModerationState`; this adds what the event does to the letter's reports:
 *
 * - `adminRestored` judges every report on it unfounded. They stop counting
 *   (the `Flag_countsTowardHide` update trigger takes them off `flagCount`), so
 *   only new reports can hold it again, and `082-moderation-sync.sql` never
 *   re-holds it.
 * - `adminDismissed` does the same as `adminRestored` to the reports, only on
 *   a letter that is still showing: once it is held or hidden, the admin was
 *   looking at a stale queue and gets CONFLICT rather than a silent restore.
 * - `adminHid` closes the open reports as upheld and leaves them counting.
 *
 * A restore or hide that changes the letter is also recorded as a review, which
 * the model check learns from (`reviews.ts`).
 *
 * `writeFirst` runs inside the same transaction, after the lock and before the
 * letter is read, so a report and the hold it causes commit together.
 *
 * Answers the letter's status after the event.
 */
export const applyModeration = async (
  database: Db,
  postId: string,
  event: ModerationEvent,
  writeFirst?: (tx: Tx) => Promise<void>,
) =>
  await database.transaction(async (tx) => {
    const locked = await tx
      .select({ id: post.id })
      .from(post)
      .where(eq(post.id, postId))
      .for("update");

    if (locked.length === 0) {
      throw postNotFound();
    }

    await writeFirst?.(tx);

    const [current] = await tx
      .select({
        flagCount: post.flagCount,
        heldBy: post.heldBy,
        moderationNote: post.moderationNote,
        status: post.status,
      })
      .from(post)
      .where(eq(post.id, postId));

    if (current === undefined) {
      throw postNotFound();
    }

    if (event.kind === "adminDismissed" && current.status !== "PUBLISHED") {
      throw new ORPCError("CONFLICT", {
        message: "This letter was held or hidden since the queue loaded",
      });
    }

    const next = nextModerationState(current, event);

    if (next !== null) {
      await tx.update(post).set(next).where(eq(post.id, postId));

      if (event.kind === "adminRestored") {
        await recordRestore(tx, postId, current);
      } else if (event.kind === "adminHid") {
        await recordHide(tx, postId, current);
      }
    }

    if (event.kind === "adminRestored" || event.kind === "adminDismissed") {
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

/** Writes a report with `writeFlag` and, in the same transaction, holds the
    letter if its counting flags now pass the threshold. */
export const recordReport = async (
  database: Db,
  postId: string,
  writeFlag: (tx: Tx) => Promise<void>,
) => await applyModeration(database, postId, { kind: "reported" }, writeFlag);
