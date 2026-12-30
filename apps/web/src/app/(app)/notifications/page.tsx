import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@repo/ui/components/button";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { notificationInfiniteArgs } from "./notification-query.ts";
import { caller, HydrateClient, prefetchInfinite, orpc } from "#/orpc/server.tsx";
import { MarkAllReadButton, NotificationsPage } from "./notifications-page.tsx";
import { NOINDEX } from "#/lib/seo.ts";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Notifications",
};

const Page = async () => {
  const { user } = await caller.auth.workspace();

  if (!user) {
    return (
      <>
        <PageHeader title="Notifications" />
        <PageContent className="flex flex-col items-center gap-4">
          <p className="text-muted-foreground text-center text-sm">
            Sign in to see replies to letters you wrote or commented on.
          </p>
          <Link href="/auth/sign-in?next=/notifications" className={buttonVariants()}>
            Sign in
          </Link>
        </PageContent>
      </>
    );
  }

  prefetchInfinite(orpc.notification.list.infiniteOptions(notificationInfiniteArgs()));

  return (
    <HydrateClient>
      <PageHeader title="Notifications">
        <MarkAllReadButton />
      </PageHeader>
      <PageContent className="flex flex-col gap-5">
        <NotificationsPage />
      </PageContent>
    </HydrateClient>
  );
};

export default Page;
