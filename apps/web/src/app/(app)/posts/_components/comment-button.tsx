import Link from "next/link";
import NumberFlow from "@number-flow/react";
import { MessageCircleIcon } from "lucide-react";
import { buttonVariants } from "@repo/ui/components/button";
import { cn } from "cn";

import type { FeedPost } from "@repo/contract";

interface Props {
  post: FeedPost;
}

export const CommentButton = ({ post }: Props) => (
  <Link
    className={cn(buttonVariants({ size: "action", variant: "ghost" }))}
    href={`/posts/${post.id}`}
  >
    <MessageCircleIcon data-icon="inline-start" />
    <span className="min-w-3">
      <NumberFlow value={post.commentCount} />
      <span className="sr-only"> comments, click to see details</span>
    </span>
  </Link>
);
