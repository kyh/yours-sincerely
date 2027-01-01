"use client";

import Link from "next/link";
import { cn } from "cn";

import type { FeedLayout } from "@repo/contract/client/preferences";
import type { FeedPost } from "@repo/contract";
import { ProfileLink } from "#/app/(app)/profile/_components/profile-link.tsx";
import { CommentButton } from "./comment-button.tsx";
import { LikeButton } from "./like-button.tsx";
import { MoreButton } from "./more-button.tsx";
import { ShareButton } from "./share-button.tsx";
import { TimerButton } from "./timer-button.tsx";

interface Props {
  post: FeedPost;
  layout?: FeedLayout;
  minHeight?: boolean;
  selectable?: boolean;
  asLink?: boolean;
  showComment?: boolean;
  showTimer?: boolean;
  showMore?: boolean;
  onDeleted?: () => void;
}

export const PostContent = ({
  post,
  layout = "list",
  minHeight = false,
  selectable = true,
  asLink = true,
  showComment = true,
  showTimer = true,
  showMore = true,
  onDeleted,
}: Props) => {
  const contentClass = cn(
    "whitespace-pre-wrap",
    selectable && "select-text",
    minHeight && "min-h-[50dvh]",
  );

  return (
    <article className={cn("wrap-break-word", layout === "stack" && "flex size-full flex-col")}>
      {asLink ? (
        <Link href={`/posts/${post.id}`}>
          <p className={contentClass}>{post.content}</p>
        </Link>
      ) : (
        <p className={contentClass}>{post.content}</p>
      )}
      <footer
        className={cn(
          "flex flex-col sm:flex-row sm:justify-between",
          layout === "stack" ? "mt-auto pt-3" : "mt-5",
        )}
      >
        <div className="flex items-center gap-1 text-sm italic">
          <span>Yours Sincerely,</span>
          {post.userId && <ProfileLink userId={post.userId} displayName={post.createdBy} />}
        </div>
        <div className="text-muted-foreground -mx-2 mt-3 flex items-center justify-between sm:mt-0 sm:ml-0 sm:gap-1">
          {showComment && <CommentButton post={post} />}
          <LikeButton post={post} />
          {showTimer && <TimerButton post={post} />}
          <ShareButton post={post} />
          {showMore && <MoreButton post={post} onDeleted={onDeleted} />}
        </div>
      </footer>
    </article>
  );
};
