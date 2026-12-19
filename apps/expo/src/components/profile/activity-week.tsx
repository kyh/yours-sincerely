import { useState } from "react";
import { View } from "react-native";
import Svg, { Ellipse, G, Rect, Text as SvgText } from "react-native-svg";
import { toast } from "sonner-native";

import type { CalendarTheme as Theme, WeekdayActivity } from "@repo/contract/user/user-calendar";
import {
  calendarLevelColor as levelColor,
  DEFAULT_WEEKDAY_LABELS,
  FULL_DAY_LABELS,
} from "@repo/contract/user/user-calendar";
import { useThemeColors } from "#/components/theme-colors.ts";

/** Weekly activity bubbles — RN port of the web activity-week chart. */
interface Props {
  data: WeekdayActivity;
  theme: Theme;
}

export const ActivityWeek = ({ data, theme }: Props) => {
  const colors = useThemeColors();
  const [width, setWidth] = useState(0);

  const step = width / DEFAULT_WEEKDAY_LABELS.length;

  return (
    <View
      className="w-full"
      onLayout={(event) => {
        setWidth(event.nativeEvent.layout.width);
      }}
    >
      {width > 0 && (
        <Svg width={width} height={100}>
          <Rect
            fill={theme.level0}
            width={width}
            height={16}
            rx={8}
            ry={8}
            transform={[{ translateY: 84 }]}
          />
          <G transform={[{ translateX: width * 0.055 }]}>
            {DEFAULT_WEEKDAY_LABELS.map((day, index) => {
              const { count, level } = data[day];
              const summary = `${count} posts written on ${FULL_DAY_LABELS[day]}s`;

              return (
                <Ellipse
                  key={day}
                  cx={index * step}
                  cy={50}
                  rx={level * 4}
                  ry={level * 4}
                  fill={levelColor(theme, level)}
                  strokeWidth={1}
                  stroke={theme.stroke}
                  accessible
                  accessibilityLabel={summary}
                  onPress={() => {
                    toast(summary);
                  }}
                />
              );
            })}
          </G>
          <G transform={[{ translateX: width * 0.05 }]}>
            {DEFAULT_WEEKDAY_LABELS.map((day, index) => (
              <SvgText
                key={day}
                transform={[{ translateX: index * step }, { translateY: 96 }]}
                fontSize={12}
                fill={colors.mutedForeground}
              >
                {day.charAt(0)}
              </SvgText>
            ))}
          </G>
        </Svg>
      )}
    </View>
  );
};
