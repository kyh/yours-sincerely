import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { postMenuActions } from "@repo/contract/post/post-menu";
import type { PostMenuAction } from "@repo/contract/post/post-menu";
import { useMutation } from "@tanstack/react-query";
import { Ban, Flag, MoreVertical, Trash2 } from "lucide-react-native";
import { toast } from "sonner-native";

import type { FeedPost } from "#/lib/api.tsx";
import { BottomDrawer, DrawerItem } from "#/components/ui/bottom-drawer.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Dialog } from "#/components/ui/dialog.tsx";
import { Text } from "#/components/ui/text.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";
import { orpc } from "#/lib/api.tsx";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import { afterBlocksChanged, afterPostDeleted } from "#/lib/query-policies.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { ReportForm } from "./report-form";

interface Props {
  post: FeedPost;
}

interface PostMenuItem {
  icon: ReactNode;
  label: string;
  handlePress: () => void;
}

export const MoreButton = ({ post }: Props) => {
  const { width } = useWindowDimensions();
  const isWide = width >= 640;
  const colors = useThemeColors();
  const { user } = useWorkspaceUser();

  const [sheet, setSheet] = useState<{ open: boolean; view: "menu" | "report" }>({
    open: false,
    view: "menu",
  });

  const close = () => {
    setSheet((current) => ({ ...current, open: false }));
  };

  const deleteMutation = useMutation(
    orpc.post.deletePost.mutationOptions({
      onError: () => toast.error("Could not delete this post. Please try again."),
      onSuccess: () => {
        toast.success("You have deleted this post");
        void ignoreRejection(afterPostDeleted());
      },
    }),
  );

  const blockMutation = useMutation(
    orpc.block.createBlock.mutationOptions({
      onError: () => toast.error("Could not block this user. Please try again."),
      onSuccess: () => {
        toast.success("You have blocked this user");
        void ignoreRejection(afterBlocksChanged());
      },
    }),
  );

  const iconSize = 16;

  const menuEntries: Record<PostMenuAction, PostMenuItem> = {
    block: {
      handlePress: () => {
        blockMutation.mutate({ blockingId: post.userId });
      },
      icon: <Ban size={iconSize} color={colors.foreground} />,
      label: "Stop seeing content from this user",
    },
    delete: {
      handlePress: () => {
        deleteMutation.mutate({ postId: post.id });
      },
      icon: <Trash2 size={iconSize} color={colors.foreground} />,
      label: "Delete Post",
    },
    report: {
      handlePress: () => {
        setSheet({ open: true, view: "report" });
      },
      icon: <Flag size={iconSize} color={colors.foreground} />,
      label: "Report Post",
    },
  };

  const items = postMenuActions(post, user?.id).map((action) => menuEntries[action]);

  const menuItems = items.map((item, index) =>
    isWide ? (
      <Button
        key={item.label}
        variant="ghost"
        className="rounded-sm px-8"
        style={{
          borderBottomColor: index < items.length - 1 ? colors.border : "transparent",
          height: 66,
        }}
        onPress={item.handlePress}
      >
        {item.icon}
        <Text className="text-foreground text-sm font-medium">{item.label}</Text>
      </Button>
    ) : (
      <DrawerItem key={item.label} icon={item.icon} label={item.label} onPress={item.handlePress} />
    ),
  );

  const content =
    sheet.view === "report" ? (
      <View className={isWide ? "p-6" : "px-2 pt-4"}>
        <ReportForm postId={post.id} onReported={close} />
      </View>
    ) : (
      menuItems
    );

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Post options"
        hitSlop={6}
        className="active:bg-accent size-8 items-center justify-center rounded-lg"
        onPress={() => {
          setSheet({ open: true, view: "menu" });
        }}
      >
        <MoreVertical size={iconSize} color={colors.mutedForeground} />
      </Pressable>
      {isWide ? (
        <Dialog
          open={sheet.open}
          onClose={close}
          label={sheet.view === "report" ? "Report this letter" : "Post Settings"}
          padding={0}
          showCloseButton={false}
        >
          {content}
        </Dialog>
      ) : (
        <BottomDrawer open={sheet.open} onClose={close}>
          {content}
        </BottomDrawer>
      )}
    </>
  );
};
