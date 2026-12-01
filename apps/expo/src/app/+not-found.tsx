import { View } from "react-native";

import { Button } from "#/components/ui/button.tsx";
import { Text } from "#/components/ui/text.tsx";
import { useTabNavigation } from "#/lib/use-tab-navigation.ts";

const NotFoundScreen = () => {
  const navigateToTab = useTabNavigation();

  return (
    <View className="flex-1 items-start gap-5 py-5">
      <Text>Could not find the page you were looking for</Text>
      <Button
        variant="outline"
        onPress={() => {
          navigateToTab("/");
        }}
      >
        Return Home
      </Button>
    </View>
  );
};

export default NotFoundScreen;
