import { View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { signInWithPasswordInput, signUpInput } from "@repo/contract/auth/auth-schema";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner-native";

import { Button } from "#/components/ui/button.tsx";
import { FormField } from "#/components/auth/form-field.tsx";
import { useReleasePushIdentity } from "#/components/notifications/push-notification-registration.tsx";
import { orpc } from "#/lib/api.tsx";
import { resetAfterSessionChanged } from "#/lib/query-policies.ts";
import { isTabHref, useTabNavigation } from "#/lib/use-tab-navigation.ts";
import { useValidatedForm } from "./use-validated-form";

/** Port of the web auth-form — email + password sign in/up. The session
    cookie from the response is captured by the fetch wrapper. */
interface Props {
  type: "signin" | "signup";
  /** Where to land after a successful sign-in/sign-up. Mirrors the web
      form's `nextPath` redirect target. */
  next?: Href;
}

const showMutationError = (mutationError: { message: string }) =>
  toast.error(mutationError.message);

const signInFormInput = signInWithPasswordInput.extend({
  password: signInWithPasswordInput.shape.password.min(1, "Password is required"),
});

export const AuthForm = ({ type, next = "/" }: Props) => {
  const router = useRouter();
  const pathname = usePathname();
  const navigateToTab = useTabNavigation();
  const releasePushIdentity = useReleasePushIdentity();

  const form = useValidatedForm(type === "signup" ? signUpInput : signInFormInput, {
    email: "",
    password: "",
  });

  const onSuccess = async () => {
    if (type === "signin") {
      await releasePushIdentity();
    }

    await resetAfterSessionChanged();

    if (next !== pathname) {
      if (isTabHref(next)) {
        navigateToTab(next);
      } else {
        router.replace(next);
      }
    }
  };

  const signIn = useMutation(
    orpc.auth.signInWithPassword.mutationOptions({ onError: showMutationError, onSuccess }),
  );

  const signUp = useMutation(
    orpc.auth.signUp.mutationOptions({ onError: showMutationError, onSuccess }),
  );

  const handleSubmit = () => {
    if (signIn.isPending || signUp.isPending) {
      return;
    }

    const credentials = form.submit();

    if (credentials === null) {
      return;
    }

    if (type === "signup") {
      signUp.mutate(credentials);
    } else {
      signIn.mutate(credentials);
    }
  };

  return (
    <View className="gap-5">
      <View>
        <FormField
          {...form.field("email")}
          label="Email"
          position="first"
          testID="email-input"
          placeholder="name@example.com"
          autoCapitalize="none"
          autoComplete="email"
          autoCorrect={false}
          keyboardType="email-address"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => {
            form.focus("password");
          }}
        />
        <FormField
          {...form.field("password")}
          label="Password"
          position="last"
          testID="password-input"
          placeholder="******"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={type === "signup" ? "new-password" : "current-password"}
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
          secureTextEntry
        />
      </View>
      <Button onPress={handleSubmit} loading={signIn.isPending || signUp.isPending}>
        {type === "signin" ? "Login" : "Sign Up"}
      </Button>
    </View>
  );
};
