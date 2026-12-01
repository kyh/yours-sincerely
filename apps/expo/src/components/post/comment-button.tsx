import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { MessageCircle } from "lucide-react-native";

import type { FeedPost } from "#/lib/api.tsx";
import { AnimatedNumber } from "#/components/ui/animated-number.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";

interface Props {
  post: FeedPost;
}

export const CommentButton = ({ post }: Props) => {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${post.commentCount} comments, open post`}
      hitSlop={6}
      className="active:bg-accent h-8 flex-row items-center gap-1.5 rounded-lg px-2"
      onPress={() => {
        router.push({ params: { "post-id": post.id }, pathname: "/posts/[post-id]" });
      }}
    >
      <MessageCircle size={16} color={colors.mutedForeground} />
      <View className="min-w-3">
        <AnimatedNumber value={post.commentCount} className="text-base" />
      </View>
    </Pressable>
  );
};
