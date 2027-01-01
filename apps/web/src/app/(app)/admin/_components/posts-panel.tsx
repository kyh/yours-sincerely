"use client";

import { useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { XIcon } from "lucide-react";

import { orpc } from "#/orpc/browser.ts";
import { AdminPostCard } from "./admin-post.tsx";
import { adminHref } from "./admin-view.ts";
import { Pager } from "./moderation-actions.tsx";

interface PostsView {
  page: number;
  query: string;
  userId?: string;
}

const postsQuery = (view: PostsView) =>
  orpc.admin.listPosts.queryOptions({ input: view, placeholderData: keepPreviousData });

/** Every letter and comment, newest first; `userId` narrows it to one writer. */
export const PostsPanel = ({ userId }: { userId?: string }) => {
  const [view, setView] = useState<Omit<PostsView, "userId">>({ page: 0, query: "" });
  const { data, isPending, isError } = useQuery(postsQuery({ ...view, userId }));

  return (
    <section aria-label="Posts" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Search posts"
          placeholder="Search letters"
          className="max-w-xs flex-1"
          defaultValue={view.query}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              setView({ page: 0, query: event.currentTarget.value });
            }
          }}
          onBlur={(event) => {
            if (event.currentTarget.value !== view.query) {
              setView({ page: 0, query: event.currentTarget.value });
            }
          }}
        />
        {userId !== undefined && (
          <Link
            href={adminHref({ tab: "posts" })}
            className={buttonVariants({ size: "sm", variant: "secondary" })}
          >
            One writer only
            <XIcon data-icon="inline-end" aria-label="Show every writer" />
          </Link>
        )}
      </div>
      {isPending && <p className="text-muted-foreground text-sm">Loading…</p>}
      {isError && <p className="text-destructive text-sm">Could not load posts.</p>}
      {data?.posts.length === 0 && <p className="text-muted-foreground text-sm">No posts match.</p>}
      {data?.posts.map((post) => (
        <AdminPostCard key={post.id} post={post} />
      ))}
      {data && (
        <Pager
          page={view.page}
          hasMore={data.hasMore}
          onPageChange={(page) => {
            setView({ ...view, page });
          }}
        />
      )}
    </section>
  );
};
