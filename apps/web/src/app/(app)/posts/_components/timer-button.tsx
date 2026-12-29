"use client";

import { useState } from "react";
import { getExpiryProgress } from "@repo/contract/post/post-content";
import { Popover, PopoverContent, PopoverTrigger } from "@repo/ui/components/popover";
import { formatDistance } from "date-fns";

import { Button } from "@repo/ui/components/button";
import type { FeedPost } from "@repo/contract";

interface Props {
  post: FeedPost;
}

export const TimerButton = ({ post }: Props) => {
  const [now, setNow] = useState(() => new Date());

  if (!post.createdAt) {
    return null;
  }

  const { percentage, end, isExpired } = getExpiryProgress(post.createdAt, now);
  const formattedTime = isExpired ? "Expired" : `Disappears in ${formatDistance(now, end)}`;

  return (
    <Popover
      onOpenChange={(open) => {
        if (open) {
          setNow(new Date());
        }
      }}
    >
      <PopoverTrigger
        openOnHover
        render={<Button variant="ghost" size="icon-action" className="cursor-pointer" />}
      >
        <span
          className="relative inline-block size-4 rounded-full bg-[length:150%] bg-center bg-blend-overlay"
          style={{
            backgroundImage: `conic-gradient(
              rgba(120, 120, 120, 0.1) calc(3.6deg * ${percentage}),
              rgba(120, 120, 120, 0.5) calc(3.6deg * ${percentage})
            )`,
          }}
          data-percentage={percentage}
        >
          <span className="sr-only">{formattedTime}</span>
        </span>
      </PopoverTrigger>
      <PopoverContent side="top" size="tip">
        {formattedTime}
      </PopoverContent>
    </Popover>
  );
};
