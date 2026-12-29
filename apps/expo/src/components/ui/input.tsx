import type { ComponentPropsWithRef } from "react";
import { TextInput } from "react-native";

import { cn } from "cn";
import { useThemeColors } from "#/components/theme-colors.ts";

type InputProps = ComponentPropsWithRef<typeof TextInput> & {
  /** `bare` drops the box, for an input inside a field that draws its own. */
  variant?: "bare" | "default";
};

export const Input = ({ className, variant = "default", ...props }: InputProps) => {
  const colors = useThemeColors();

  return (
    <TextInput
      className={cn(
        "text-foreground w-full font-sans text-base",
        variant === "bare"
          ? "min-h-0 p-0"
          : "border-input bg-background min-h-11 rounded-lg border px-3 py-2",
        className,
      )}
      placeholderTextColor={colors.mutedForeground}
      {...props}
      lineBreakModeIOS={props.lineBreakModeIOS ?? (props.multiline === true ? undefined : "clip")}
    />
  );
};
