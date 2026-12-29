"use client";

import { useState } from "react";
import { REVIEW_QUEUES } from "@repo/contract/admin/admin-schema";
import type { ReviewQueue } from "@repo/contract/admin/admin-schema";
import { FLAG_REASON_LABELS } from "@repo/contract/flag/flag-schema";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { Button } from "@repo/ui/components/button";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { orpc } from "#/orpc/browser.ts";
import { AdminPostCard, Ago } from "./admin-post.tsx";
import { adminHref } from "./admin-view.ts";
import { Pager } from "./moderation-actions.tsx";

const reviewQuery = (input: { page: number; postId?: string | undefined; queue: ReviewQueue }) =>
  orpc.admin.listReview.queryOptions({ input, placeholderData: keepPreviousData });

const QUEUE_LABELS: Record<ReviewQueue, string> = { hidden: "Hidden", pending: "Needs review" };

const EMPTY_LABELS: Record<ReviewQueue, string> = {
  hidden: "Nothing is hidden.",
  pending: "Nothing to review. All caught up.",
};

/**
 * Letters the model held, letters reports held, and showing letters with open
 * reports. Restore publishes one; Keep hidden takes it out of the queue. With
 * `postId`, only that letter, whatever its status.
 */
export const ReviewPanel = ({ postId }: { postId?: string | undefined }) => {
  const [view, setView] = useState<{ page: number; queue: ReviewQueue }>({
    page: 0,
    queue: "pending",
  });

  const { data, isPending, isError } = useQuery(reviewQuery({ ...view, postId }));

  return (
    <section aria-label="Review" className="flex flex-col gap-4">
      {postId !== undefined && (
        <p className="text-muted-foreground text-sm">
          One letter, with every report on it.{" "}
          <Link href={adminHref({ tab: "review" })} className="underline">
            See the whole queue
          </Link>
        </p>
      )}
      {postId === undefined && (
        <div className="flex gap-2">
          {REVIEW_QUEUES.map((queue) => (
            <Button
              key={queue}
              type="button"
              size="sm"
              variant={view.queue === queue ? "secondary" : "ghost"}
              aria-pressed={view.queue === queue}
              onClick={() => {
                setView({ page: 0, queue });
              }}
            >
              {QUEUE_LABELS[queue]}
            </Button>
          ))}
        </div>
      )}
      {isPending && <p className="text-muted-foreground text-sm">Loading…</p>}
      {isError && <p className="text-destructive text-sm">Could not load the queue.</p>}
      {data?.items.length === 0 && (
        <p className="text-muted-foreground text-sm">
          {postId === undefined ? EMPTY_LABELS[view.queue] : "That letter was deleted."}
        </p>
      )}
      {data?.items.map(({ post, reports }) => (
        <AdminPostCard
          key={post.id}
          post={post}
          reportsSeenAt={reports
            .filter((report) => !report.resolved)
            .map((report) => report.updatedAt)
            .toSorted()
            .at(-1)}
        >
          {reports.length > 0 && (
            <ul className="bg-muted/50 flex flex-col gap-2 rounded-md p-2 text-sm">
              {reports.map((report) => (
                <li key={report.reporterId} className="flex flex-col gap-0.5">
                  <span className="text-muted-foreground text-xs">
                    {report.reason === null ? "Flagged" : FLAG_REASON_LABELS[report.reason]} by{" "}
                    {resolveDisplayName(report.reporterName)} · <Ago date={report.createdAt} />
                    {report.resolved && " · closed"}
                    {!report.resolved &&
                      report.countsTowardHide === false &&
                      " · new account, doesn't count toward hide"}
                  </span>
                  {report.comment !== null && <span>{report.comment}</span>}
                  {report.contactEmail !== null && (
                    <a
                      href={`mailto:${report.contactEmail}`}
                      className="text-muted-foreground text-xs hover:underline"
                    >
                      {report.contactEmail}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </AdminPostCard>
      ))}
      {data && postId === undefined && (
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
