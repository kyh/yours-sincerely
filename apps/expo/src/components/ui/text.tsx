import type { TextProps as RNTextProps } from "react-native";
import { Text as RNText } from "react-native";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "cn";

const textVariants = cva("font-sans", {
  defaultVariants: { tone: "default" },
  variants: {
    align: { center: "text-center" },
    italic: { true: "italic" },
    size: {
      "2xl": "text-2xl tracking-tight",
      base: "text-base",
      "base-tight": "text-base leading-none",
      lg: "text-lg",
      sm: "text-sm",
      xl: "text-xl",
      xs: "text-xs",
    },
    tabular: { true: "tabular-nums" },
    tone: {
      default: "text-foreground",
      destructive: "text-destructive",
      inverse: "text-white dark:text-neutral-900",
      "inverse-muted": "text-neutral-300 dark:text-neutral-600",
      muted: "text-muted-foreground",
      primary: "text-primary",
      "primary-foreground": "text-primary-foreground",
      success: "text-green-800 dark:text-green-200",
    },
    underline: { true: "underline" },
    uppercase: { true: "uppercase" },
    weight: {
      bold: "font-bold",
      extrabold: "font-extrabold",
      medium: "font-medium",
      semibold: "font-semibold",
    },
  },
});

export type TextVariants = VariantProps<typeof textVariants>;

/** Base text — applies the app font + foreground color so ported web
    components can rely on the same defaults the web body styles provide. */
export const Text = ({
  align,
  className,
  italic,
  size,
  tabular,
  tone,
  underline,
  uppercase,
  weight,
  ...props
}: RNTextProps & TextVariants) => (
  <RNText
    className={cn(
      textVariants({ align, italic, size, tabular, tone, underline, uppercase, weight }),
      className,
    )}
    {...props}
  />
);
