import type { ReactNode } from "react";
import { View } from "react-native";
import { LegendList } from "@legendapp/list/react-native";
import { useLocalSearchParams } from "expo-router";
import { ORPCError } from "@orpc/client";
import { useQuery } from "@tanstack/react-query";

import { BackButton } from "#/components/layout/back-button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Text } from "#/components/ui/text.tsx";
import { QueryErrorState } from "#/components/ui/query-error-state.tsx";
import { PostContent } from "#/components/post/post-content.tsx";
import { PostForm } from "#/components/post/post-form.tsx";
import { orpc } from "#/lib/api.tsx";
import { getReadingTime } from "@repo/contract/post/post-content";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";

/** Port of apps/web (app)/posts/[postId]/post-page.tsx. */
const PostScreen = () => {
  const { "post-id": postId } = useLocalSearchParams<"/posts/[post-id]">();

  const { data, error, isPending, isError, refetch } = useQuery(
    orpc.post.getPost.queryOptions({ input: { postId } }),
  );

  const post = data?.post;

  const isGone = isError && error instanceof ORPCError && error.code === "NOT_FOUND";
  let content: ReactNode;

  if (isGone) {
    content = (
      <View className="flex-1 items-center justify-center px-5 py-5">
        <Text size="sm">This letter is gone</Text>
      </View>
    );
  } else if (isError && post === undefined) {
    content = (
      <View className="flex-1 py-5">
        <QueryErrorState
          message="Couldn't load this letter. Check your connection and try again."
          onRetry={() => {
            void ignoreRejection(refetch());
          }}
        />
      </View>
    );
  } else if (isPending || post === undefined) {
    content = (
      <View className="flex-1 items-center justify-center py-5">
        <Spinner />
      </View>
    );
  } else {
    content = (
      <LegendList
        style={{ flex: 1 }}
        data={post.comments ?? []}
        keyExtractor={(comment) => comment.id}
        contentContainerStyle={{ paddingVertical: 20 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        ListHeaderComponent={
          <View className="gap-5">
            <View className="flex-row items-center justify-between">
              <BackButton fallback="/" label="Back" />
              <Text size="xs">{getReadingTime(post.content).text}</Text>
            </View>
            {isError && (
              <QueryErrorState
                message="Couldn't refresh this letter."
                onRetry={() => {
                  void ignoreRejection(refetch());
                }}
              />
            )}
            <Card>
              <PostContent post={post} layout="stack" asLink={false} showComment={false} />
            </Card>

            <PostForm parentId={post.id} placeholder="Comment on this love letter…" />

            <View className="flex-row items-center gap-2 py-3">
              <Text tone="muted" size="sm">
                Comments ({post.commentCount})
              </Text>
              <View className="bg-border h-px flex-1" />
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text className="my-5" align="center" size="sm">
            No comments
          </Text>
        }
        renderItem={({ item }) => (
          <View className="border-border border-b pt-5 pb-3">
            <PostContent post={item} showTimer={false} showComment={false} />
          </View>
        )}
      />
    );
  }

  return content;
};

export default PostScreen;
