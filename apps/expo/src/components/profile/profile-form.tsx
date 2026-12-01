import { useState } from "react";
import { TextInput, View } from "react-native";
import { ANONYMOUS_DISPLAY_NAME, resolveDisplayName } from "@repo/contract/user/user-display";
import { MAX_DISPLAY_NAME_LENGTH } from "@repo/contract/post/post-schema";
import { updateUserInput } from "@repo/contract/user/user-schema";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner-native";

import { ProfileAvatar } from "#/components/profile-avatar.tsx";
import { Text } from "#/components/ui/text.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";
import { orpc } from "#/lib/api.tsx";
import { refreshProfileData, refreshWorkspaceIdentity } from "#/lib/query-policies.ts";
import { useSeededState } from "#/lib/use-seeded-state.ts";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";

/** Avatar + editable display name (owner only), saved on blur —
    port of the web profile-form. */
interface Props {
  userId: string;
  readonly?: boolean;
}

export const ProfileForm = ({ userId, readonly = false }: Props) => {
  const colors = useThemeColors();
  const { data } = useQuery(orpc.user.getUser.queryOptions({ input: { userId } }));
  const user = data?.user;

  const [displayName, setDisplayName] = useSeededState(
    user && resolveDisplayName(user.displayName),
    ANONYMOUS_DISPLAY_NAME,
  );

  const [error, setError] = useState<string | null>(null);

  const updateUser = useMutation(
    orpc.user.updateUser.mutationOptions({
      onError: () => {
        toast.error("Could not update profile. Please try again.");
      },
      onSuccess: () => {
        toast.success("Profile successfully updated");
        void ignoreRejection(refreshProfileData());
        void ignoreRejection(refreshWorkspaceIdentity());
      },
    }),
  );

  const handleBlur = () => {
    if (user === undefined || user === null) {
      return;
    }

    if (displayName === resolveDisplayName(user.displayName)) {
      setError(null);

      return;
    }

    const parsed = updateUserInput.safeParse({ displayName });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid name");

      return;
    }

    setError(null);
    updateUser.mutate(parsed.data);
  };

  if (readonly) {
    return (
      <View className="items-center gap-2">
        <ProfileAvatar
          name={
            user === undefined ||
            user.displayName === undefined ||
            user.displayName === null ||
            user.displayName === ""
              ? user?.id
              : user.displayName
          }
        />
        <Text className="px-3 py-1 text-center text-xl font-bold">{displayName}</Text>
      </View>
    );
  }

  return (
    <View className="items-center gap-2">
      <ProfileAvatar
        name={
          user === undefined ||
          user.displayName === undefined ||
          user.displayName === null ||
          user.displayName === ""
            ? user?.id
            : user.displayName
        }
      />
      <TextInput
        accessibilityLabel="Display name"
        lineBreakModeIOS="clip"
        accessibilityState={{ busy: updateUser.isPending }}
        value={displayName}
        editable={!updateUser.isPending}
        maxLength={MAX_DISPLAY_NAME_LENGTH}
        returnKeyType="done"
        onChangeText={(value) => {
          setDisplayName(value);
          setError(null);
        }}
        onBlur={handleBlur}
        placeholder="Your name"
        placeholderTextColor={colors.mutedForeground}
        className="text-foreground min-h-11 w-full rounded px-3 py-1 font-sans text-xl font-bold"
        style={{ textAlign: "center" }}
      />
      {updateUser.isPending && <Text className="text-muted-foreground text-xs">Saving…</Text>}
      {error !== null && (
        <Text accessibilityRole="alert" className="text-destructive text-xs">
          {error}
        </Text>
      )}
    </View>
  );
};
