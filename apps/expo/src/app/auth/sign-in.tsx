import { Pressable, View } from "react-native";
import { Link, useLocalSearchParams } from "expo-router";
import { safeNextPath } from "@repo/contract/auth/auth-navigation";

import { AuthForm } from "#/components/auth/auth-form.tsx";
import { AuthScreen } from "#/components/auth/auth-screen.tsx";
import { Text } from "#/components/ui/text.tsx";
import { resolveNextRoute } from "#/components/auth/next-route.ts";

const SignInScreen = () => {
  const { next } = useLocalSearchParams<{ next?: string | string[] }>();
  const nextParam = safeNextPath(next);

  return (
    <AuthScreen>
      <View className="mt-2">
        <AuthForm type="signin" next={resolveNextRoute(next)} />
      </View>
      <View className="flex-row items-center justify-center gap-1">
        <Link href={{ params: { next: nextParam }, pathname: "/auth/sign-up" }} asChild>
          <Pressable
            accessibilityRole="link"
            className="min-h-11 min-w-11 items-center justify-center"
          >
            <Text tone="muted" size="xs" underline>
              Sign up
            </Text>
          </Pressable>
        </Link>
        <Text tone="muted" size="xs">
          ·
        </Text>
        <Link href="/auth/password-reset" asChild>
          <Pressable accessibilityRole="link" className="min-h-11 items-center justify-center">
            <Text tone="muted" size="xs" underline>
              Forgot password?
            </Text>
          </Pressable>
        </Link>
      </View>
    </AuthScreen>
  );
};

export default SignInScreen;
