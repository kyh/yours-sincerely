import Link from "next/link";
import { Logo } from "@repo/ui/components/logo";

import { AsideHeader } from "#/components/layout/aside-header.tsx";
import { NotFoundContent } from "#/components/layout/not-found-content.tsx";
import { Sidebar } from "#/components/layout/sidebar.tsx";
import { HydrateClient, prefetch, orpc } from "#/orpc/server.tsx";

export const dynamic = "force-dynamic";

const Page = () => {
  prefetch(orpc.auth.workspace.queryOptions());

  return (
    <HydrateClient>
      <section className="page-layout">
        <div className="area-nav-header">
          <Link href="/" aria-label="Yours Sincerely home">
            <Logo aria-hidden="true" />
          </Link>
        </div>
        <Sidebar />
        <NotFoundContent />
        <AsideHeader />
      </section>
    </HydrateClient>
  );
};

export default Page;
