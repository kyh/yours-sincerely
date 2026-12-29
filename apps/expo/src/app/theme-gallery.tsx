import { Pressable, ScrollView, View } from "react-native";
import { Redirect } from "expo-router";

import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Text } from "#/components/ui/text.tsx";
import { themes, useTheme } from "#/components/theme-provider.tsx";

/** Dev screen: verifies every theme's tokens render correctly on native. */
const ThemeGallery = () => {
  const { theme, setTheme } = useTheme();

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  return (
    <ScrollView contentContainerStyle={{ gap: 16, paddingVertical: 20 }}>
      <View className="flex-row flex-wrap gap-2">
        {themes.map((option) => (
          <Pressable
            key={option.id}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: theme === option.id }}
            onPress={() => {
              setTheme(option.id);
            }}
            className={
              theme === option.id
                ? "border-ring min-h-11 min-w-11 items-center justify-center rounded-full border-2 p-1"
                : "min-h-11 min-w-11 items-center justify-center rounded-full border-2 border-transparent p-1"
            }
          >
            <View
              className="border-border size-8 rounded-full border"
              style={{ backgroundColor: option.color }}
            />
          </Pressable>
        ))}
      </View>
      <Text tone="muted" size="sm">
        Active: {theme}
      </Text>

      <Card>
        <Text size="lg" weight="semibold">
          A tiny beautiful letter
        </Text>
        <Text tone="muted">This is what a card looks like — muted text on the card surface.</Text>
        <View className="flex-row gap-2">
          <Button>Publish</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
        </View>
        <View className="flex-row gap-2">
          <Button variant="secondary">Secondary</Button>
          <Button variant="destructive">Delete</Button>
          <Button loading>Loading</Button>
        </View>
      </Card>

      <Input placeholder="Write a little love letter…" />

      <View className="flex-row items-center gap-3">
        <Spinner />
        <Text>Regular 400</Text>
        <Text weight="medium">Medium 500</Text>
        <Text weight="bold">Bold 700</Text>
      </View>

      <View className="bg-primary rounded-lg p-3">
        <Text tone="primary-foreground" align="center" weight="medium">
          Primary surface
        </Text>
      </View>
    </ScrollView>
  );
};

export default ThemeGallery;
