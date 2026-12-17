"use client";

import Link from "next/link";
import { parseServerDate } from "@repo/contract/server-date";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { formatDistanceToNowStrict } from "date-fns";

import type { RouterOutputs } from "@repo/contract";
import { adminHref, permalinkOf } from "./admin-view.ts";
import { BanToggle, DeletePostButton } from "./moderation-actions.tsx";

type AdminPost = RouterOutputs["admin"]["listPosts"]["posts"][number];

export const Ago = ({ date }: { date: string }) => {
  const parsed = parseServerDate(date);

  return (
    <time dateTime={parsed.toISOString()} title={parsed.toLocaleString()} suppressHydrationWarning>
      {formatDistanceToNowStrict(parsed, { addSuffix: true })}
    </time>
  );
};

export const BannedBadge = () => (
  <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-xs font-medium">
    Banned
  </span>
);

/** One letter or comment with who wrote it and what can be done to it. */
export const AdminPostCard = ({
  children,
  post,
}: {
  children?: React.ReactNode;
  post: AdminPost;
}) => {
  const author = resolveDisplayName(post.createdBy);

  return (
    <article className="outline-border flex select-text flex-col gap-3 rounded-md px-3 py-3 outline -outline-offset-1">
      <header className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Link
          href={adminHref({ tab: "posts", userId: post.userId })}
          className="text-foreground font-medium hover:underline"
        >
          {author}
        </Link>
        {post.authorDisabled && <BannedBadge />}
        <span aria-hidden="true">·</span>
        <Ago date={post.createdAt} />
        {post.parentId !== null && (
          <>
            <span aria-hidden="true">·</span>
            <span>comment</span>
          </>
        )}
        {post.hidden && (
          <>
            <span aria-hidden="true">·</span>
            <span>hidden by flags</span>
          </>
        )}
        {!post.permalinkHidden && (
          <Link href={permalinkOf(post)} className="ml-auto hover:underline">
            Open
          </Link>
        )}
      </header>
      <p className="text-sm whitespace-pre-wrap">{post.content}</p>
      <p className="text-muted-foreground text-xs">
        {post.likeCount} likes · {post.commentCount} comments · {post.flagCount} flags counting
        toward hide
      </p>
      {children}
      <footer className="flex flex-wrap justify-end gap-2">
        <DeletePostButton postId={post.id} />
        <BanToggle
          displayName={author}
          disabled={post.authorDisabled}
          isAdmin={post.authorIsAdmin}
          userId={post.userId}
        />
      </footer>
    </article>
  );
};
