import { ScrollView, View } from "react-native";
import Svg, { G, Rect, Text as SvgText } from "react-native-svg";
import { format, parseISO } from "date-fns";
import { toast } from "sonner-native";

import type {
  CalendarDay as Day,
  CalendarLevel as Level,
  CalendarTheme as Theme,
  PostsHeatmap,
} from "@repo/contract/user/user-calendar";
import { calendarLevelColor as levelColor } from "@repo/contract/user/user-calendar";
import { Text } from "#/components/ui/text.tsx";
import { useThemeColors } from "#/components/theme-colors.ts";

const BLOCK_SIZE = 12;
const BLOCK_MARGIN = 4;
const BLOCK_RADIUS = 2;
const FONT_SIZE = 12;
const DATE_FORMAT = "MMM do, yyyy";
const LEGEND_LEVELS: Level[] = [0, 1, 2, 3, 4];

const getTooltipMessage = (day: Day) => {
  const date = format(parseISO(day.date), DATE_FORMAT);

  if (!day.count) {
    return `No posts on ${date}`;
  }

  return `${day.count} post${day.count > 1 ? "s" : ""} on ${date}`;
};

interface Props {
  heatmap: PostsHeatmap;
  theme: Theme;
}

export const ActivityCalendar = ({ heatmap: { monthLabels, weeks }, theme }: Props) => {
  const colors = useThemeColors();
  const textHeight = FONT_SIZE + 2 * BLOCK_MARGIN;
  const width = weeks.length * (BLOCK_SIZE + BLOCK_MARGIN) - BLOCK_MARGIN;
  const height = textHeight + (BLOCK_SIZE + BLOCK_MARGIN) * 7 - BLOCK_MARGIN;

  return (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}>
      <View className="items-center gap-2" style={{ width }}>
        <Svg width={width} height={height}>
          <G>
            {monthLabels.map((label) => (
              <SvgText
                key={`${label.x}-${label.text}`}
                transform={[
                  {
                    translateX: Math.min(
                      (BLOCK_SIZE + BLOCK_MARGIN) * label.x,
                      width - FONT_SIZE * 3,
                    ),
                  },
                  { translateY: FONT_SIZE },
                ]}
                fontSize={FONT_SIZE}
                fill={colors.foreground}
              >
                {label.text}
              </SvgText>
            ))}
          </G>
          {weeks.map((week, weekIndex) => (
            <G
              key={week.map((day) => day?.date ?? "empty").join("|")}
              transform={[{ translateX: (BLOCK_SIZE + BLOCK_MARGIN) * weekIndex }]}
            >
              {week.map((day, dayIndex) =>
                day === undefined ? null : (
                  <Rect
                    key={day.date}
                    transform={[
                      { translateY: textHeight + (BLOCK_SIZE + BLOCK_MARGIN) * dayIndex },
                    ]}
                    width={BLOCK_SIZE}
                    height={BLOCK_SIZE}
                    rx={BLOCK_RADIUS}
                    fill={levelColor(theme, day.level)}
                    strokeWidth={1}
                    stroke={theme.stroke}
                    accessible
                    accessibilityLabel={getTooltipMessage(day)}
                    onPress={() => {
                      toast(getTooltipMessage(day));
                    }}
                  />
                ),
              )}
            </G>
          ))}
        </Svg>
        <View className="w-full flex-row items-center justify-end gap-1">
          <Text tone="muted" size="xs">
            Less
          </Text>
          <Svg width={(BLOCK_SIZE + BLOCK_MARGIN) * 5 - BLOCK_MARGIN} height={BLOCK_SIZE}>
            {LEGEND_LEVELS.map((level) => (
              <Rect
                key={level}
                transform={[{ translateX: (BLOCK_SIZE + BLOCK_MARGIN) * level }]}
                width={BLOCK_SIZE}
                height={BLOCK_SIZE}
                rx={BLOCK_RADIUS}
                fill={levelColor(theme, level)}
                strokeWidth={1}
                stroke={theme.stroke}
              />
            ))}
          </Svg>
          <Text tone="muted" size="xs">
            More
          </Text>
        </View>
      </View>
    </ScrollView>
  );
};
