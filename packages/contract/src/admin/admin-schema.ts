import { z } from "zod";

/** Rows per page on every admin list. */
export const ADMIN_PAGE_SIZE = 25;

const page = z.number().int().min(0).max(10_000).default(0);

const search = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((query) => (query === undefined || query === "" ? undefined : query));

/** `pending`: held by the model or by reports, or reported and still showing,
    waiting for an admin. `hidden`: reviewed and kept hidden. */
export const REVIEW_QUEUES = ["pending", "hidden"] as const;

export type ReviewQueue = (typeof REVIEW_QUEUES)[number];

export const listReviewInput = z.object({
  page,
  /** Only this letter, whatever its status: what a report email links to. */
  postId: z.string().min(1).optional(),
  queue: z.enum(REVIEW_QUEUES).default("pending"),
});

export const listUsersInput = z.object({
  bannedOnly: z.boolean().default(false),
  page,
  query: search,
});

export const listPostsInput = z.object({
  page,
  query: search,
  userId: z.string().min(1).optional(),
});

export const adminPostInput = z.object({
  postId: z.string().min(1),
});

export const dismissReportsInput = adminPostInput.extend({
  /** The newest `updatedAt` among the open reports the moderator read. A report
      newer than this is refused with CONFLICT rather than dismissed unread. */
  reportsSeenAt: z.string().min(1),
});

export const banUserInput = z.object({
  /** Also deletes every letter and comment they wrote. */
  deletePosts: z.boolean().default(false),
  userId: z.string().min(1),
});

export const unbanUserInput = z.object({
  userId: z.string().min(1),
});
