import { type } from "@orpc/contract";

import { protectedBase } from "../base.ts";
import type { FlagReason } from "../flag/flag-schema.ts";
import type { ModerationSource, PostStatus } from "../post/post-schema.ts";
import {
  adminPostInput,
  banUserInput,
  dismissReportsInput,
  listPostsInput,
  listReviewInput,
  listUsersInput,
  unbanUserInput,
} from "./admin-schema.ts";

interface AdminOverview {
  bannedUserCount: number;
  postCount: number;
  /** Letters in the `pending` review queue. */
  reviewCount: number;
  userCount: number;
}

interface AdminUser {
  createdAt: string;
  disabled: boolean;
  displayName: string | null;
  email: string | null;
  id: string;
  isAdmin: boolean;
  postCount: number;
}

/** Any letter or comment, hidden or not: moderation sees past the feed's filters. */
interface AdminPost {
  authorDisabled: boolean;
  authorIsAdmin: boolean;
  commentCount: number;
  content: string;
  createdAt: string;
  createdBy: string | null;
  flagCount: number;
  /** Who took it out of view. A published letter has one only if the model held it and an admin showed it. */
  heldBy: ModerationSource | null;
  /** Out of the feed and off its letter's page for everyone but its author. */
  hidden: boolean;
  /** The page `permalinkOf` opens (the letter, for a comment) answers 404. */
  permalinkHidden: boolean;
  id: string;
  likeCount: number;
  /** The model's `category: reason` when it held the letter or described one an admin hid. */
  moderationNote: string | null;
  parentId: string | null;
  status: PostStatus;
  userId: string;
}

/** One `Flag` row. `comment` is the reporter's own words. */
interface AdminReport {
  comment: string | null;
  /** Where the reporter asked to be reached. */
  contactEmail: string | null;
  countsTowardHide: boolean | null;
  createdAt: string;
  reporterId: string;
  reason: FlagReason | null;
  reporterName: string | null;
  resolved: boolean;
  /** Moves when the reporter reports again; `admin.dismissReports` checks it. */
  updatedAt: string;
}

interface ReviewItem {
  post: AdminPost;
  reports: AdminReport[];
}

/**
 * Every procedure needs `User.role = 'ADMIN'`: `@repo/service` implements the
 * router with `os.admin.use(requireAdmin)`, so anyone else gets 401 or 403
 * before their input is read.
 */
export const adminContract = {
  banUser: protectedBase
    .input(banUserInput)
    .output(type<{ deletedPostCount: number; user: { disabled: boolean; id: string } }>()),
  deletePost: protectedBase.input(adminPostInput).output(type<{ post: { id: string } }>()),
  listPosts: protectedBase
    .input(listPostsInput)
    .output(type<{ hasMore: boolean; posts: AdminPost[] }>()),
  dismissReports: protectedBase
    .input(dismissReportsInput)
    .output(type<{ post: { status: PostStatus } }>()),
  /** Hides a letter after review: `HIDDEN`, its open reports closed as upheld. */
  hidePost: protectedBase.input(adminPostInput).output(type<{ post: { status: PostStatus } }>()),
  listReview: protectedBase
    .input(listReviewInput)
    .output(type<{ hasMore: boolean; items: ReviewItem[] }>()),
  listUsers: protectedBase
    .input(listUsersInput)
    .output(type<{ hasMore: boolean; users: AdminUser[] }>()),
  overview: protectedBase.output(type<AdminOverview>()),
  /** Judges a hold or a report a false flag: `PUBLISHED`, every report on it dismissed. */
  restorePost: protectedBase.input(adminPostInput).output(type<{ post: { status: PostStatus } }>()),
  unbanUser: protectedBase
    .input(unbanUserInput)
    .output(type<{ user: { disabled: boolean; id: string } }>()),
};
