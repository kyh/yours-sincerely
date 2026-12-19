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

export const REPORT_STATUSES = ["open", "resolved"] as const;

export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const listReportsInput = z.object({
  page,
  status: z.enum(REPORT_STATUSES).default("open"),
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

export const banUserInput = z.object({
  /** Also deletes every letter and comment they wrote. */
  deletePosts: z.boolean().default(false),
  userId: z.string().min(1),
});

export const unbanUserInput = z.object({
  userId: z.string().min(1),
});
