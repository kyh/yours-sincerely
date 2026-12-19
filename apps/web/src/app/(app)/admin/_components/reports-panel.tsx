"use client";

import { useState } from "react";
import { REPORT_STATUSES } from "@repo/contract/admin/admin-schema";
import type { ReportStatus } from "@repo/contract/admin/admin-schema";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { Button } from "@repo/ui/components/button";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { orpc } from "#/orpc/browser.ts";
import { AdminPostCard, Ago } from "./admin-post.tsx";
import { DismissReportsButton, Pager } from "./moderation-actions.tsx";

const reportsQuery = (input: { page: number; status: ReportStatus }) =>
  orpc.admin.listReports.queryOptions({ input, placeholderData: keepPreviousData });

const STATUS_LABELS: Record<ReportStatus, string> = { open: "Open", resolved: "Dismissed" };

export const ReportsPanel = () => {
  const [view, setView] = useState<{ page: number; status: ReportStatus }>({
    page: 0,
    status: "open",
  });

  const { data, isPending, isError } = useQuery(reportsQuery(view));

  return (
    <section aria-label="Reports" className="flex flex-col gap-4">
      <div className="flex gap-2">
        {REPORT_STATUSES.map((status) => (
          <Button
            key={status}
            type="button"
            size="sm"
            variant={view.status === status ? "secondary" : "ghost"}
            aria-pressed={view.status === status}
            onClick={() => {
              setView({ page: 0, status });
            }}
          >
            {STATUS_LABELS[status]}
          </Button>
        ))}
      </div>
      {isPending && <p className="text-muted-foreground text-sm">Loading…</p>}
      {isError && <p className="text-destructive text-sm">Could not load reports.</p>}
      {data?.reportedPosts.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {view.status === "open" ? "Nothing to review. All caught up." : "No dismissed reports."}
        </p>
      )}
      {data?.reportedPosts.map(({ post, reports }) => (
        <AdminPostCard key={post.id} post={post}>
          <ul className="bg-muted/50 flex flex-col gap-2 rounded-md p-2 text-sm">
            {reports.map((report) => (
              <li key={report.reporterId} className="flex flex-col gap-0.5">
                <span className="text-muted-foreground text-xs">
                  Reported by {resolveDisplayName(report.reporterName)} ·{" "}
                  <Ago date={report.createdAt} />
                  {!report.resolved &&
                    report.countsTowardHide === false &&
                    " · new account, doesn't count toward hide"}
                </span>
                <span>
                  {report.comment ?? <em className="text-muted-foreground">No reason given</em>}
                </span>
              </li>
            ))}
          </ul>
          {view.status === "open" && (
            <div className="flex justify-end">
              <DismissReportsButton postId={post.id} />
            </div>
          )}
        </AdminPostCard>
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
