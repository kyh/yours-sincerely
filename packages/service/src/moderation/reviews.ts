import { and, desc, eq, gte, isNotNull, or } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { post } from "@repo/db/drizzle-schema";

import type { Review } from "./learning-core.ts";
import { isDeclined, verdictFromNote } from "./moderation-core.ts";

const REVIEWS_READ = 200;

// WARNING: never move this earlier: letters written before the model check went live (UTC) were never sent to the model.
const CHECK_LIVE_SINCE = "2026-12-24 08:00:00";

/**
 * An admin's latest decisions, newest first, read off the letters themselves: a
 * hidden letter with a note was kept back, and a published one still marked
 * `MODEL` was shown against the model's hold. The date bound is an index range,
 * so this never scans the older letters.
 */
export const loadReviews = async (database: Db) => {
  const rows = await database
    .select({ note: post.moderationNote, status: post.status })
    .from(post)
    .where(
      and(
        gte(post.createdAt, CHECK_LIVE_SINCE),
        isNotNull(post.moderationNote),
        or(eq(post.status, "HIDDEN"), and(eq(post.status, "PUBLISHED"), eq(post.heldBy, "MODEL"))),
      ),
    )
    .orderBy(desc(post.updatedAt))
    .limit(REVIEWS_READ);

  return rows.map(
    ({ note, status }) =>
      ({ decision: status === "HIDDEN" ? "KEPT" : "SHOWN", note: note ?? "" }) satisfies Review,
  );
};

const lacksReason = (note: string | null) => {
  const verdict = note === null ? null : verdictFromNote(note);

  return note === null || (verdict !== null && isDeclined(verdict));
};

/** The text of a hidden letter that has no reason to learn from and that the model has already been sent. */
export const findUndescribed = async (database: Db, postId: string) => {
  const found = await database.query.post.findFirst({
    columns: { content: true, moderationNote: true },
    where: { createdAt: { gte: CHECK_LIVE_SINCE }, id: postId, status: "HIDDEN" },
  });

  return found !== undefined && lacksReason(found.moderationNote) ? found.content : null;
};

/**
 * Stores the model's words for a letter an admin hid, unless it was restored in
 * the meantime. The model never judged that letter by itself, so it stops being
 * the one that held it: restoring the letter later then clears the note instead
 * of teaching the model that its hold was wrong.
 */
export const saveDescription = async (database: Db, postId: string, note: string) => {
  await database.transaction(async (tx) => {
    const [hidden] = await tx
      .select({ heldBy: post.heldBy, moderationNote: post.moderationNote })
      .from(post)
      .where(and(eq(post.id, postId), eq(post.status, "HIDDEN")))
      .for("update");

    if (hidden !== undefined && lacksReason(hidden.moderationNote)) {
      await tx
        .update(post)
        .set({ heldBy: hidden.heldBy === "REPORTS" ? "REPORTS" : "ADMIN", moderationNote: note })
        .where(eq(post.id, postId));
    }
  });
};
