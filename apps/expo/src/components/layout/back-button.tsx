import { Pressable } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { ArrowLeft } from "lucide-react-native";

import { Text } from "#/components/ui/text.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";
import { cn } from "cn";

interface Props {
  /** Where to go when this screen was opened cold (deep link, push) and
      there is no history to pop. */
  fallback: Href;
  label?: string;
}

export const BackButton = ({ fallback, label }: Props) => {
  const router = useRouter();
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? "Back"}
      className={cn(
        "active:bg-accent -ml-2 min-h-11 min-w-11 flex-row items-center gap-1 rounded-lg px-2",
        label !== undefined && "min-w-16",
      )}
      onPress={() => {
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace(fallback);
        }
      }}
    >
      <ArrowLeft size={16} color={colors.foreground} />
      {label !== undefined && (
        <Text size="sm" weight="medium">
          {label}
        </Text>
      )}
    </Pressable>
  );
};
