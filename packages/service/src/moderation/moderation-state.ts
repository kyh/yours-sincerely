import type { ModerationSource, PostStatus } from "@repo/contract/post/post-schema";

/**
 * More than this many COUNTING flags (`Post.flagCount`) holds a letter for
 * review. Mirrored by the literal 3 in `sql/082-moderation-sync.sql`, which
 * cannot import it.
 */
export const FLAG_HIDE_THRESHOLD = 3;

/**
 * The moderation columns of a `Post` row. `heldBy` and `moderationNote` are
 * null while it is `PUBLISHED`, except on a letter an admin showed against the
 * model's hold: it keeps both, which is what the model check learns from
 * (`reviews.ts`).
 */
export interface ModerationState {
  heldBy: ModerationSource | null;
  moderationNote: string | null;
  status: PostStatus;
}

/**
 * What can happen to a letter. Two sources take it out of view, the model when
 * it is written and reports once enough of them count; an admin's review then
 * puts it back or keeps it hidden. Every source goes through the same
 * transitions, so a held letter looks the same in the queue whoever held it.
 */
export type ModerationEvent =
  | { kind: "modelFlagged"; note: string }
  | { kind: "reported" }
  | { kind: "adminDismissed" }
  | { kind: "adminHid" }
  | { kind: "adminRestored" };

export const PUBLISHED_STATE: ModerationState = {
  heldBy: null,
  moderationNote: null,
  status: "PUBLISHED",
};

/**
 * The one place a letter's moderation state changes. Answers the new state, or
 * null when the event changes nothing:
 *
 * - `modelFlagged`, or `reported` once `flagCount` passes the threshold:
 *   PUBLISHED → HELD. A letter already out of view stays as it is, so a report
 *   never undoes a review.
 * - `adminHid`: PUBLISHED or HELD → HIDDEN, keeping who first held it.
 * - `adminRestored`: HELD or HIDDEN → PUBLISHED, keeping the note of a letter the
 *   model held.
 * - `adminDismissed`: no change; it only judges a showing letter's reports.
 */
export const nextModerationState: (
  current: ModerationState & { flagCount: number },
  event: ModerationEvent,
) => ModerationState | null = (current, event) => {
  if (event.kind === "modelFlagged") {
    return current.status === "PUBLISHED"
      ? { heldBy: "MODEL", moderationNote: event.note, status: "HELD" }
      : null;
  }

  if (event.kind === "reported") {
    return current.status === "PUBLISHED" && current.flagCount > FLAG_HIDE_THRESHOLD
      ? { heldBy: "REPORTS", moderationNote: null, status: "HELD" }
      : null;
  }

  if (event.kind === "adminHid") {
    return current.status === "HIDDEN"
      ? null
      : {
          heldBy: current.heldBy ?? "ADMIN",
          moderationNote: current.moderationNote,
          status: "HIDDEN",
        };
  }

  if (event.kind === "adminDismissed") {
    return null;
  }

  if (current.status === "PUBLISHED") {
    return null;
  }

  return current.heldBy === "MODEL"
    ? { heldBy: "MODEL", moderationNote: current.moderationNote, status: "PUBLISHED" }
    : PUBLISHED_STATE;
};
