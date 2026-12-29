import { and, eq, notExists, or, sql } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { block } from "@repo/db/drizzle-schema";
import type { AnyColumn } from "drizzle-orm";

/**
 * The viewer has not blocked this author. A correlated NOT EXISTS rather than
 * the viewer's whole block list fetched on a separate round-trip and passed back
 * down as a literal array. No viewer, no blocks, no filter.
 */
export const notBlockedBy = (database: Db, viewerId: string | undefined, authorId: AnyColumn) =>
  viewerId === undefined
    ? undefined
    : notExists(
        database
          .select({ blocked: sql`1` })
          .from(block)
          .where(and(eq(block.blockerId, viewerId), eq(block.blockingId, authorId))),
      );

const visibleByStatus = (
  viewerId: string | undefined,
  row: { status: AnyColumn; userId: AnyColumn },
) =>
  viewerId === undefined
    ? eq(row.status, "PUBLISHED")
    : (or(eq(row.status, "PUBLISHED"), eq(row.userId, viewerId)) ?? eq(row.status, "PUBLISHED"));

/**
 * Whether `post.getPost` would serve this post to this viewer. Every read that
 * shows or points at a post applies this one rule, so a notification can never
 * lead to a letter that answers NOT_FOUND. A letter out of `PUBLISHED` (held by
 * the model or by reports, or hidden by an admin) is served to its author
 * alone, so moderating it never looks like losing it.
 *
 * Expiry is deliberately NOT part of it: a letter leaves the feed after 21 days
 * but stays readable at its permalink. Share links do not die.
 */
export const postVisibleTo = (
  database: Db,
  viewerId: string | undefined,
  row: { status: AnyColumn; userId: AnyColumn },
) => {
  const published = visibleByStatus(viewerId, row);

  return and(published, notBlockedBy(database, viewerId, row.userId)) ?? published;
};

/**
 * How far back `getPostsByUser` will look. It is a public endpoint, so it must
 * not be an unbounded scan of one user's whole history. The widest grid any
 * client renders is `HEATMAP_DAYS.wide` (200 days, `@repo/contract/calendar`),
 * so 400 is double the deepest thing that is drawn; `post-utils.test.ts` fails
 * if it ever drops below that grid.
 *
 * NOTE: expiry is deliberately NOT applied here — the profile heatmap counts
 * expired posts on purpose, or streaks would retroactively erase themselves.
 */
export const POST_HISTORY_WINDOW_DAYS = 400;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The oldest `createdAt` `getPostsByUser` will return, as a Postgres
 * `timestamp`-comparable ISO string (the column is `mode: "string"`).
 */
export const getPostHistoryFloor = (now: Date = new Date()) =>
  new Date(now.getTime() - POST_HISTORY_WINDOW_DAYS * DAY_MS).toISOString();
