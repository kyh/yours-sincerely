import type { Metadata } from "next";
import { FEED_PAGE_SIZE } from "@repo/contract/post/post-schema";
import { cn } from "cn";

import type { FeedFilters } from "@repo/contract";
import { PostFeed } from "#/app/(app)/posts/_components/post-feed.tsx";
import { NewPostButton, PostForm } from "#/app/(app)/posts/_components/post-form.tsx";
import { PageAside, PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { feedInfiniteArgs } from "#/lib/feed-query.ts";
import { getFeedLayout } from "#/lib/feed-layout.ts";
import { siteConfig } from "#/lib/site-config.ts";
import { caller, HydrateClient, prefetchInfinite, orpc } from "#/orpc/server.tsx";
import { pageMetadata } from "#/lib/seo.ts";

export const metadata: Metadata = pageMetadata({ path: "/" });

const feedFilters: FeedFilters = {
  limit: FEED_PAGE_SIZE,
};

const Page = async () => {
  const [feedLayout, placeholder] = await Promise.all([
    getFeedLayout(),
    caller.prompt.getRandomPrompt(),
  ]);

  prefetchInfinite(orpc.post.getFeed.infiniteOptions(feedInfiniteArgs(feedFilters)));

  return (
    <HydrateClient>
      <PageHeader title="Home" />
      <PageContent className="flex flex-col gap-5">
        <div
          className={cn("border-border hidden border-b pb-5", feedLayout === "list" && "md:block")}
        >
          <PostForm placeholder={placeholder} />
        </div>
        <PostFeed filters={feedFilters} layout={feedLayout} />
        <div
          className={cn(
            "pointer-events-none fixed right-0 bottom-16 left-0 z-10 md:bottom-5",
            feedLayout === "list" && "md:hidden",
          )}
        >
          <div className="mx-auto flex w-full max-w-(--breakpoint-xl) px-5">
            <div className="pointer-events-auto ml-auto">
              <NewPostButton placeholder={placeholder} />
            </div>
          </div>
        </div>
      </PageContent>
      <PageAside>
        <section className="my-6 overflow-auto">
          <p className="sr-only">{siteConfig.description}</p>
        </section>
      </PageAside>
    </HydrateClient>
  );
};

export default Page;
