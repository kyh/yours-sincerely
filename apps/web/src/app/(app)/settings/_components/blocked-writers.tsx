"use client";

import { Suspense } from "react";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { Button } from "@repo/ui/components/button";
import { toast } from "@repo/ui/components/sonner";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";

import { ProfileAvatar } from "#/components/profile-avatar.tsx";
import { getAvatarUrl } from "#/lib/avatars.ts";
import { afterBlocksChanged } from "#/lib/query-policies.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { orpc } from "#/orpc/browser.ts";

const BlockedList = () => {
  const queryClient = useQueryClient();

  const {
    data: { blocks },
  } = useSuspenseQuery(orpc.block.listBlocks.queryOptions());

  const deleteBlock = useMutation(
    orpc.block.deleteBlock.mutationOptions({
      onError: () => toast.error("Could not unblock this writer. Please try again."),
      onSuccess: async () => {
        await afterBlocksChanged(queryClient);
        toast.success("You will see content from this writer again");
      },
    }),
  );

  if (blocks.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        You haven&apos;t blocked anyone. Blocking a writer hides all of their letters from your
        feed.
      </p>
    );
  }

  return (
    <ul className="divide-border -my-2 divide-y">
      {blocks.map((writer) => {
        const displayName = resolveDisplayName(writer.displayName);

        return (
          <li key={writer.blockingId} className="flex items-center gap-3 py-2">
            <ProfileAvatar
              displayName={displayName}
              src={writer.displayImage ?? getAvatarUrl(displayName)}
              alt=""
            />
            <span className="min-w-0 flex-1 truncate text-sm">{displayName}</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={
                deleteBlock.isPending && deleteBlock.variables?.blockingId === writer.blockingId
              }
              onClick={() => {
                deleteBlock.mutate({ blockingId: writer.blockingId });
              }}
            >
              Unblock
            </Button>
          </li>
        );
      })}
    </ul>
  );
};

export const BlockedWriters = () => {
  const user = useWorkspaceUser();

  if (!user) {
    return null;
  }

  return (
    <div className="outline-border space-y-4 rounded-md px-3 py-4 outline -outline-offset-1">
      <h2 className="text-sm leading-none font-medium">Blocked writers</h2>
      <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
        <BlockedList />
      </Suspense>
    </div>
  );
};
