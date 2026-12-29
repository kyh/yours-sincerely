import type { ReactNode } from "react";
import { View } from "react-native";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner-native";

import { ProfileAvatar } from "#/components/profile-avatar.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Text } from "#/components/ui/text.tsx";
import { QueryErrorState } from "#/components/ui/query-error-state.tsx";
import { orpc } from "#/lib/api.tsx";
import { afterBlocksChanged } from "#/lib/query-policies.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";

/**
 * Native half of the unblock surface. Mirrors
 * `apps/web/src/app/(app)/settings/_components/blocked-writers.tsx` — one contract,
 * two implementations (web and native UI stay separate by decision).
 *
 * Blocked authors are anonymous, so the deterministic avatar is the only stable
 * identity we can show. We deliberately do not surface an excerpt of their letters:
 * showing a blocked writer's words back to the person who blocked them is exactly
 * what they asked us not to do.
 */
export const BlockedWriters = () => {
  const { user } = useWorkspaceUser();

  const blocks = useQuery({
    ...orpc.block.listBlocks.queryOptions(),
    enabled: user !== null,
  });

  const deleteBlock = useMutation(
    orpc.block.deleteBlock.mutationOptions({
      onError: () => toast.error("Could not unblock this writer. Please try again."),
      onSuccess: async () => {
        await afterBlocksChanged();
        toast.success("You will see content from this writer again");
      },
    }),
  );

  if (user === null) {
    return null;
  }

  const blocked = blocks.data?.blocks ?? [];

  let list: ReactNode;

  if (blocks.isPending) {
    list = (
      <Text tone="muted" size="xs">
        Loading…
      </Text>
    );
  } else if (blocks.isError && blocks.data === undefined) {
    list = (
      <QueryErrorState
        message="Couldn't load blocked writers. Please try again."
        onRetry={() => {
          void ignoreRejection(blocks.refetch());
        }}
      />
    );
  } else if (blocked.length === 0) {
    list = (
      <Text tone="muted" size="xs">
        You haven&apos;t blocked anyone. Blocking a writer hides all of their letters from your
        feed.
      </Text>
    );
  } else {
    list = (
      <View className="gap-2">
        {blocked.map((writer) => {
          const displayName = resolveDisplayName(writer.displayName);

          return (
            <View key={writer.blockingId} className="flex-row items-center gap-3">
              <ProfileAvatar name={displayName} src={writer.displayImage ?? undefined} size={36} />
              <Text className="flex-1" size="sm" numberOfLines={1}>
                {displayName}
              </Text>
              <Button
                variant="secondary"
                accessibilityLabel={`Unblock ${displayName}`}
                disabled={deleteBlock.isPending}
                loading={
                  deleteBlock.isPending && deleteBlock.variables.blockingId === writer.blockingId
                }
                onPress={() => {
                  deleteBlock.mutate({ blockingId: writer.blockingId });
                }}
              >
                Unblock
              </Button>
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <View className="border-border gap-3 rounded-md border px-3 py-4">
      <Text size="sm" weight="medium">
        Blocked writers
      </Text>
      {list}
    </View>
  );
};
