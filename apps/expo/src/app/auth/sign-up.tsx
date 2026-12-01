import { useLocalSearchParams } from "expo-router";

import { SignUpContent } from "#/components/auth/sign-up-content.tsx";
import { resolveNextRoute } from "#/components/auth/next-route.ts";

const SignUpScreen = () => {
  const { next } = useLocalSearchParams<{ next?: string | string[] }>();

  return <SignUpContent next={resolveNextRoute(next)} />;
};

export default SignUpScreen;
