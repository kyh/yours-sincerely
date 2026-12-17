import { type } from "@orpc/contract";

import { protectedBase } from "../base.ts";
import {
  adminPostInput,
  banUserInput,
  listPostsInput,
  listReportsInput,
  listUsersInput,
  unbanUserInput,
} from "./admin-schema.ts";

interface AdminOverview {
  bannedUserCount: number;
  openReportCount: number;
  postCount: number;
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
  /** Auto-hidden by flags: out of the feed and off its letter's page. */
  hidden: boolean;
  /** The page `permalinkOf` opens (the letter, for a comment) answers 404. */
  permalinkHidden: boolean;
  id: string;
  likeCount: number;
  parentId: string | null;
  userId: string;
}

/** One `Flag` row. `comment` is the reporter's own words. */
interface AdminReport {
  comment: string | null;
  countsTowardHide: boolean | null;
  createdAt: string;
  reporterId: string;
  reporterName: string | null;
  resolved: boolean;
}

interface ReportedPost {
  post: AdminPost;
  reports: AdminReport[];
}

/** Every procedure needs `User.role = 'ADMIN'`: `@repo/service` implements the
    router with `os.admin.use(requireAdmin)`, so anyone else gets 401 or 403
    before their input is read. */
export const adminContract = {
  banUser: protectedBase
    .input(banUserInput)
    .output(type<{ deletedPostCount: number; user: { disabled: boolean; id: string } }>()),
  deletePost: protectedBase.input(adminPostInput).output(type<{ post: { id: string } }>()),
  listPosts: protectedBase
    .input(listPostsInput)
    .output(type<{ hasMore: boolean; posts: AdminPost[] }>()),
  listReports: protectedBase
    .input(listReportsInput)
    .output(type<{ hasMore: boolean; reportedPosts: ReportedPost[] }>()),
  listUsers: protectedBase
    .input(listUsersInput)
    .output(type<{ hasMore: boolean; users: AdminUser[] }>()),
  overview: protectedBase.output(type<AdminOverview>()),
  resolveReports: protectedBase.input(adminPostInput).output(type<{ resolvedCount: number }>()),
  unbanUser: protectedBase
    .input(unbanUserInput)
    .output(type<{ user: { disabled: boolean; id: string } }>()),
};
