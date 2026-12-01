"use client";

import { Card } from "@repo/ui/components/card";
import { isDarkTheme, useTheme } from "#/components/theme.tsx";
import { useMediaQuery } from "@repo/ui/hooks/use-media-query";
import { useSuspenseQuery } from "@tanstack/react-query";

import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { orpc } from "#/orpc/browser.ts";
import { ActivityCalendar } from "./activity-calendar.tsx";
import { ActivityStats } from "./activity-stats.tsx";
import { ActivityWeek } from "./activity-week.tsx";
import {
  createPostsDailyActivity,
  createPostsHeatmap,
  FULL_DAY_LABELS,
  HEATMAP_DAYS,
  HEATMAP_WIDE_MIN_WIDTH,
  PROFILE_CALENDAR_THEMES,
} from "@repo/contract/user/user-calendar";
import { ProfileForm } from "./profile-form.tsx";

interface ProfileProps {
  userId: string;
}

const ProfileNotFound = () => (
  <h1>Hmm, can&apos;t seem to find the person you&apos;re looking for</h1>
);

export const Profile = ({ userId }: ProfileProps) => {
  const { resolvedTheme } = useTheme();
  const currentUser = useWorkspaceUser();

  const {
    data: { user },
  } = useSuspenseQuery(orpc.user.getUser.queryOptions({ input: { userId } }));

  const {
    data: { userStats },
  } = useSuspenseQuery(orpc.user.getUserStats.queryOptions({ input: { userId } }));

  const {
    data: { posts },
  } = useSuspenseQuery(orpc.post.getPostsByUser.queryOptions({ input: { userId } }));

  const isWide = useMediaQuery(`(min-width: ${HEATMAP_WIDE_MIN_WIDTH}px)`);

  if (!user) {
    return <ProfileNotFound />;
  }

  const allowEdit = currentUser ? currentUser.id === user.id : false;
  const dailyData = createPostsDailyActivity(posts);
  const heatmapData = createPostsHeatmap(posts, isWide ? HEATMAP_DAYS.wide : HEATMAP_DAYS.narrow);
  const theme = PROFILE_CALENDAR_THEMES[isDarkTheme(resolvedTheme) ? "dark" : "light"];

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-6 lg:grid-rows-2">
      <div className="lg:col-span-6">
        <Card className="lg:rounded-t-[calc(2rem+1px)]">
          <ProfileForm userId={userId} readonly={!allowEdit} />
          <div className="mx-auto">
            <ActivityCalendar heatmap={heatmapData} theme={theme} />
          </div>
        </Card>
      </div>
      <div className="lg:col-span-3">
        <Card className="h-60 items-center justify-center lg:rounded-bl-[calc(2rem+1px)]">
          <h2 className="text-sm font-bold">
            {dailyData.max.day === "none" ? (
              <>No daily stats yet</>
            ) : (
              <>
                Favorite day to write is on{" "}
                <span className="text-primary">{FULL_DAY_LABELS[dailyData.max.day]}s</span>
              </>
            )}
          </h2>
          <ActivityWeek data={dailyData.stats} theme={theme} />
        </Card>
      </div>
      <div className="lg:col-span-3">
        <Card className="h-60 items-center justify-center lg:rounded-br-[calc(2rem+1px)]">
          <ActivityStats
            posts={userStats?.totalPostCount ?? 0}
            likes={userStats?.totalLikeCount ?? 0}
            currentStreak={userStats?.currentPostStreak ?? 0}
            longestStreak={userStats?.longestPostStreak ?? 0}
          />
        </Card>
      </div>
    </section>
  );
};
