import { and, eq, inArray, ne, notExists, or, sql } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { block, post } from "@repo/db/drizzle-schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

interface Letter {
  id: string;
  status: (typeof post.$inferSelect)["status"];
  userId: string;
}

/**
 * Who hears about a new reply: the letter's author and everyone who has replied
 * to it, once each, never the replier.
 *
 * It names only people `postVisibleTo` would serve both posts to, so no alert
 * leads to a letter that answers NOT_FOUND: a letter out of `PUBLISHED` alerts
 * its author alone, and anyone who blocked the replier or the letter's author
 * hears nothing. Someone whose own reply is held still counts, because holding
 * it must never look like losing it.
 */
export const findReplyRecipients = async (tx: Tx, letter: Letter, replierId: string) => {
  const isLetter = eq(post.id, letter.id);

  const rows = await tx
    .selectDistinct({ userId: post.userId })
    .from(post)
    .where(
      and(
        letter.status === "PUBLISHED" ? or(isLetter, eq(post.parentId, letter.id)) : isLetter,
        ne(post.userId, replierId),
        notExists(
          tx
            .select({ blocked: sql`1` })
            .from(block)
            .where(
              and(
                eq(block.blockerId, post.userId),
                inArray(block.blockingId, [replierId, letter.userId]),
              ),
            ),
        ),
      ),
    );

  return rows.map((row) => row.userId);
};
