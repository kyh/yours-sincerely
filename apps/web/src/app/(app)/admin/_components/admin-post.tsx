"use client";

import Link from "next/link";
import { parseServerDate } from "@repo/contract/server-date";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { formatDistanceToNowStrict } from "date-fns";

import type { RouterOutputs } from "@repo/contract";
import type { ModerationSource, PostStatus } from "@repo/contract/post/post-schema";
import { adminHref, permalinkOf } from "./admin-view.ts";
import {
  BanToggle,
  DeletePostButton,
  DismissReportsButton,
  HidePostButton,
  RestorePostButton,
} from "./moderation-actions.tsx";

type AdminPost = RouterOutputs["admin"]["listPosts"]["posts"][number];

export const Ago = ({ date }: { date: string }) => {
  const parsed = parseServerDate(date);

  return (
    <time dateTime={parsed.toISOString()} title={parsed.toLocaleString()} suppressHydrationWarning>
      {formatDistanceToNowStrict(parsed, { addSuffix: true })}
    </time>
  );
};

const HELD_BY_LABELS = {
  ADMIN: "by you",
  MODEL: "by the model",
  REPORTS: "by reports",
} as const satisfies Record<ModerationSource, string>;

const StatusBadge = ({
  heldBy,
  status,
}: {
  heldBy: ModerationSource | null;
  status: PostStatus;
}) => (
  <span className="bg-muted text-foreground rounded-full px-2 py-0.5 text-xs font-medium">
    {status === "HIDDEN" ? "Hidden" : "Held"}
    {heldBy !== null && ` ${HELD_BY_LABELS[heldBy]}`}
  </span>
);

export const BannedBadge = () => (
  <span className="bg-destructive/10 text-destructive rounded-full px-2 py-0.5 text-xs font-medium">
    Banned
  </span>
);

/** One letter or comment with who wrote it and what can be done to it. */
export const AdminPostCard = ({
  children,
  post,
  reportsSeenAt,
}: {
  children?: React.ReactNode;
  post: AdminPost;
  /** The newest open report shown with the letter; unset when none is open. */
  reportsSeenAt?: string | undefined;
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
        {post.status !== "PUBLISHED" && (
          <>
            <span aria-hidden="true">·</span>
            <StatusBadge heldBy={post.heldBy} status={post.status} />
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
      {post.moderationNote !== null && (
        <p className="bg-muted/50 rounded-md p-2 text-xs">
          <span className="text-muted-foreground">Model: </span>
          {post.moderationNote}
        </p>
      )}
      {children}
      <footer className="flex flex-wrap justify-end gap-2">
        {post.status !== "PUBLISHED" && <RestorePostButton postId={post.id} />}
        {post.status === "PUBLISHED" && reportsSeenAt !== undefined && (
          <DismissReportsButton postId={post.id} reportsSeenAt={reportsSeenAt} />
        )}
        {post.status !== "HIDDEN" && <HidePostButton postId={post.id} />}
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
