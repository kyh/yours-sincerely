import type { ViewProps, ViewStyle } from "react-native";
import { Platform, View } from "react-native";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "cn";

export const PAPER_SHADOW = (
  Platform.OS === "android" && Platform.Version < 28
    ? { elevation: 2 }
    : { boxShadow: "0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)" }
) satisfies ViewStyle;

const cardVariants = cva("bg-card flex flex-col gap-5 overflow-hidden rounded-xl p-5", {
  variants: {
    sheet: {
      "bottom-left": "lg:rounded-bl-sheet",
      "bottom-right": "lg:rounded-br-sheet",
      top: "lg:rounded-t-sheet",
    },
    tall: { true: "py-8" },
  },
});

export const Card = ({
  className,
  sheet,
  style,
  tall,
  ...props
}: ViewProps & VariantProps<typeof cardVariants>) => (
  <View
    className={cn(cardVariants({ sheet, tall }), className)}
    style={[PAPER_SHADOW, style]}
    {...props}
  />
);
