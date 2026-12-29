import { View } from "react-native";

import { Button } from "#/components/ui/button.tsx";
import { Text } from "#/components/ui/text.tsx";

interface Props {
  message: string;
  onRetry: () => void;
}

export const QueryErrorState = ({ message, onRetry }: Props) => (
  <View className="flex-1 items-center justify-center gap-3 px-5">
    <Text align="center" size="sm">
      {message}
    </Text>
    <Button size="sm" variant="outline" onPress={onRetry}>
      Try again
    </Button>
  </View>
);
