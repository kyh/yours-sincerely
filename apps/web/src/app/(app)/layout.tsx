import Link from "next/link";
import { Logo } from "@repo/ui/components/logo";

import { CardStackProvider } from "#/components/providers/card-stack-provider.tsx";
import { AsideHeader } from "#/components/layout/aside-header.tsx";
import { Sidebar } from "#/components/layout/sidebar.tsx";
import { HydrateClient, prefetch, orpc } from "#/orpc/server.tsx";

export const dynamic = "force-dynamic";

const Layout = ({ children }: LayoutProps<"/">) => {
  prefetch(orpc.auth.workspace.queryOptions());

  return (
    <HydrateClient>
      <CardStackProvider>
        <section className="page-layout">
          <div className="area-nav-header">
            <Link href="/" aria-label="Yours Sincerely home">
              <Logo aria-hidden="true" />
            </Link>
          </div>
          <Sidebar />
          {children}
          <AsideHeader />
        </section>
      </CardStackProvider>
    </HydrateClient>
  );
};

export default Layout;
