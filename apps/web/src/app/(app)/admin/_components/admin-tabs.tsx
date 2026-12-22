"use client";

import Link from "next/link";
import { buttonVariants } from "@repo/ui/components/button";
import { useQuery } from "@tanstack/react-query";

import { orpc } from "#/orpc/browser.ts";
import type { AdminTab } from "./admin-view.ts";
import { ADMIN_TABS, adminHref } from "./admin-view.ts";

const countFor = (
  tab: AdminTab,
  overview: { openReportCount: number; postCount: number; userCount: number },
) => {
  if (tab === "reports") {
    return overview.openReportCount;
  }

  return tab === "users" ? overview.userCount : overview.postCount;
};

export const AdminTabs = ({ active }: { active: AdminTab }) => {
  const { data: overview } = useQuery(orpc.admin.overview.queryOptions());

  return (
    <nav aria-label="Admin sections" className="flex flex-wrap items-center gap-2">
      {ADMIN_TABS.map(({ label, tab }) => (
        <Link
          key={tab}
          href={adminHref({ tab })}
          aria-current={tab === active ? "page" : undefined}
          className={buttonVariants({ variant: tab === active ? "secondary" : "ghost" })}
        >
          {label}
          {overview && (
            <span className="text-muted-foreground tabular-nums">
              {countFor(tab, overview).toLocaleString()}
            </span>
          )}
        </Link>
      ))}
      {overview !== undefined && overview.bannedUserCount > 0 && (
        <span className="text-muted-foreground ml-auto text-xs">
          {overview.bannedUserCount.toLocaleString()} banned
        </span>
      )}
    </nav>
  );
};
