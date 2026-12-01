import { ScrollView, useWindowDimensions, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { Card } from "#/components/ui/card.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Text } from "#/components/ui/text.tsx";
import { QueryErrorState } from "#/components/ui/query-error-state.tsx";
import { isDarkTheme, useTheme } from "#/components/theme-provider.tsx";
import {
  createPostsDailyActivity,
  createPostsHeatmap,
  FULL_DAY_LABELS,
  HEATMAP_DAYS,
  HEATMAP_WIDE_MIN_WIDTH,
  PROFILE_CALENDAR_THEMES,
} from "@repo/contract/user/user-calendar";
import type { RouterOutputs } from "#/lib/api.tsx";
import { orpc } from "#/lib/api.tsx";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { cn } from "cn";
import { ActivityCalendar } from "./activity-calendar";
import { ActivityStats } from "./activity-stats";
import { ActivityWeek } from "./activity-week";
import { ProfileForm } from "./profile-form";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";

type UserStats = RouterOutputs["user"]["getUserStats"]["userStats"];

const StatsCard = ({ userStats }: { userStats: UserStats | undefined }) => (
  <Card className="min-h-60 flex-1 items-center justify-center py-8 lg:rounded-br-[33px]">
    <ActivityStats
      posts={userStats?.totalPostCount ?? 0}
      likes={userStats?.totalLikeCount ?? 0}
      currentStreak={userStats?.currentPostStreak ?? 0}
      longestStreak={userStats?.longestPostStreak ?? 0}
    />
  </Card>
);

/** Port of apps/web (app)/profile/_components/profile.tsx. */
interface Props {
  userId: string;
}

export const ProfileContent = ({ userId }: Props) => {
  const { width } = useWindowDimensions();
  const { resolvedTheme } = useTheme();
  const { user: currentUser } = useWorkspaceUser();

  const userQuery = useQuery(orpc.user.getUser.queryOptions({ input: { userId } }));
  const statsQuery = useQuery(orpc.user.getUserStats.queryOptions({ input: { userId } }));
  const postsQuery = useQuery(orpc.post.getPostsByUser.queryOptions({ input: { userId } }));

  if (userQuery.isPending || statsQuery.isPending || postsQuery.isPending) {
    return (
      <View className="flex-1 items-center justify-center py-5">
        <Spinner />
      </View>
    );
  }

  if (userQuery.isLoadingError || statsQuery.isLoadingError || postsQuery.isLoadingError) {
    return (
      <View className="flex-1 py-5">
        <QueryErrorState
          message="Couldn't load this profile. Check your connection and try again."
          onRetry={() => {
            void ignoreRejection(
              Promise.all([userQuery.refetch(), statsQuery.refetch(), postsQuery.refetch()]),
            );
          }}
        />
      </View>
    );
  }

  const user = userQuery.data?.user;

  if (user === undefined || user === null) {
    return (
      <View className="flex-1 items-center justify-center px-5 py-5">
        <Text className="text-center">
          Hmm, can&apos;t seem to find the person you&apos;re looking for
        </Text>
      </View>
    );
  }

  const userStats = statsQuery.data?.userStats;
  const posts = postsQuery.data?.posts ?? [];

  const allowEdit = currentUser !== null && currentUser.id === user.id;
  const dailyData = createPostsDailyActivity(posts);

  const heatmapData = createPostsHeatmap(
    posts,
    width >= HEATMAP_WIDE_MIN_WIDTH ? HEATMAP_DAYS.wide : HEATMAP_DAYS.narrow,
  );

  const theme = PROFILE_CALENDAR_THEMES[isDarkTheme(resolvedTheme) ? "dark" : "light"];
  const favoriteDay = dailyData.max.day === "none" ? null : FULL_DAY_LABELS[dailyData.max.day];

  return (
    <ScrollView
      contentContainerStyle={{ gap: 16, paddingVertical: 20 }}
      keyboardDismissMode="on-drag"
    >
      <Card className="lg:rounded-t-[33px]">
        <ProfileForm userId={userId} readonly={!allowEdit} />
        <ActivityCalendar heatmap={heatmapData} theme={theme} />
      </Card>
      <View className={cn("gap-4", width >= 1024 && "flex-row")}>
        <Card className="min-h-60 flex-1 items-center justify-center py-8 lg:rounded-bl-[33px]">
          <Text className="text-center text-sm font-bold">
            {dailyData.max.day === "none" ? (
              "No daily stats yet"
            ) : (
              <>
                Favorite day to write is on{" "}
                <Text className="text-primary text-sm font-bold">{favoriteDay}s</Text>
              </>
            )}
          </Text>
          <ActivityWeek data={dailyData.stats} theme={theme} />
        </Card>
        <StatsCard userStats={userStats} />
      </View>
    </ScrollView>
  );
};
