import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ORPCError } from "@orpc/server";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { NOINDEX } from "#/lib/seo.ts";
import { fetchOrNotFound, HydrateClient, orpc } from "#/orpc/server.tsx";
import { AdminTabs } from "./_components/admin-tabs.tsx";
import { parseAdminView } from "./_components/admin-view.ts";
import { PostsPanel } from "./_components/posts-panel.tsx";
import { ReviewPanel } from "./_components/review-panel.tsx";
import { UsersPanel } from "./_components/users-panel.tsx";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Admin",
};

/**
 * The moderation dashboard. Anyone who isn't an admin gets the 404 page, so
 * the route doesn't advertise itself. The first page is awaited, not
 * prefetched: the panels page with `useQuery`, which does not suspend, so a
 * streamed answer would hydrate over server HTML that showed "Loading…".
 */
const Page = async ({ searchParams }: PageProps<"/admin">) => {
  try {
    await fetchOrNotFound(orpc.admin.overview.queryOptions());
  } catch (error) {
    if (
      error instanceof ORPCError &&
      (error.code === "UNAUTHORIZED" || error.code === "FORBIDDEN")
    ) {
      notFound();
    }

    throw error;
  }

  const view = parseAdminView(await searchParams);

  if (view.tab === "review") {
    await fetchOrNotFound(
      orpc.admin.listReview.queryOptions({
        input: { page: 0, postId: view.postId, queue: "pending" },
      }),
    );
  } else if (view.tab === "users") {
    await fetchOrNotFound(
      orpc.admin.listUsers.queryOptions({ input: { bannedOnly: false, page: 0, query: "" } }),
    );
  } else {
    await fetchOrNotFound(
      orpc.admin.listPosts.queryOptions({ input: { page: 0, query: "", userId: view.userId } }),
    );
  }

  return (
    <HydrateClient>
      <PageHeader title="Admin" />
      <PageContent className="flex flex-col gap-6">
        <AdminTabs active={view.tab} />
        {view.tab === "review" && <ReviewPanel key={view.postId ?? ""} postId={view.postId} />}
        {view.tab === "users" && <UsersPanel />}
        {view.tab === "posts" && <PostsPanel key={view.userId ?? ""} userId={view.userId} />}
      </PageContent>
    </HydrateClient>
  );
};

export default Page;
