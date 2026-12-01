import { useTheme } from "#/components/theme-provider.tsx";
import { palettes } from "#/lib/theme-palette.ts";

export const useThemeColors = () => {
  const { resolvedTheme } = useTheme();

  return palettes[resolvedTheme];
};
