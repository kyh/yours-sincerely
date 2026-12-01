import { View, useWindowDimensions } from "react-native";
import { FEED_PAGE_SIZE } from "@repo/contract/post/post-schema";
import { useQuery } from "@tanstack/react-query";

import { CardStackProvider } from "#/components/post/card-stack.tsx";
import { PostFeed } from "#/components/post/post-feed.tsx";
import { PostForm } from "#/components/post/post-form.tsx";
import { orpc } from "#/lib/api.tsx";
import { useFeedLayout } from "#/lib/feed-layout.ts";

const HomeScreen = () => {
  const { layout } = useFeedLayout();
  const { width } = useWindowDimensions();
  const inlineComposer = width >= 768 && layout === "list";
  const { data: placeholder } = useQuery(orpc.prompt.getRandomPrompt.queryOptions());

  return (
    <View className="flex-1">
      <CardStackProvider key={layout}>
        <PostFeed
          layout={layout}
          filters={{ limit: FEED_PAGE_SIZE }}
          header={
            inlineComposer ? (
              <View className="border-border mb-5 border-b pb-5">
                <PostForm placeholder={placeholder} />
              </View>
            ) : null
          }
        />
      </CardStackProvider>
    </View>
  );
};

export default HomeScreen;
