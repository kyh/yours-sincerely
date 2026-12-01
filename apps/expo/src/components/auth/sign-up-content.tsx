import { Linking, View } from "react-native";
import type { Href } from "expo-router";
import { toast } from "sonner-native";

import { AuthForm } from "#/components/auth/auth-form.tsx";
import { AuthScreen } from "#/components/auth/auth-screen.tsx";
import { Text } from "#/components/ui/text.tsx";
import { siteConfig } from "#/lib/site-config.ts";

export const SignUpContent = ({ next }: { next: Href }) => (
  <AuthScreen>
    <View className="mt-2">
      <AuthForm type="signup" next={next} />
    </View>
    <Text className="text-muted-foreground px-8 text-center text-xs">
      By clicking continue, you agree to our{" "}
      <Text
        accessibilityRole="link"
        className="underline"
        onPress={() => {
          void (async () => {
            try {
              await Linking.openURL(`${siteConfig.url}/terms`);
            } catch {
              toast.error("Could not open Terms of Use. Please try again.");
            }
          })();
        }}
      >
        Terms of Use
      </Text>{" "}
      and{" "}
      <Text
        accessibilityRole="link"
        className="underline"
        onPress={() => {
          void (async () => {
            try {
              await Linking.openURL(`${siteConfig.url}/privacy`);
            } catch {
              toast.error("Could not open Privacy Policy. Please try again.");
            }
          })();
        }}
      >
        Privacy Policy
      </Text>
      .
    </Text>
  </AuthScreen>
);
