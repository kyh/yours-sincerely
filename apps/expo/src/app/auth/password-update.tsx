import { View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { setPasswordFormInput } from "@repo/contract/auth/auth-schema";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner-native";
import { z } from "zod";

import { Button } from "#/components/ui/button.tsx";
import { AuthScreen } from "#/components/auth/auth-screen.tsx";
import { useReleasePushIdentity } from "#/components/notifications/push-notification-registration.tsx";
import { FormField } from "#/components/auth/form-field.tsx";
import { useValidatedForm } from "#/components/auth/use-validated-form.ts";
import { orpc } from "#/lib/api.tsx";
import { resetAfterSessionChanged } from "#/lib/query-policies.ts";
import { useTabNavigation } from "#/lib/use-tab-navigation.ts";

const resetToken = z.string().min(1);

/** Deep-link target: yourssincerely://auth/password-update?token=... */
const PasswordUpdateScreen = () => {
  const navigateToTab = useTabNavigation();
  const releasePushIdentity = useReleasePushIdentity();
  const params = useLocalSearchParams();
  const tokenParam = resetToken.safeParse(params.token);
  const token = tokenParam.success ? tokenParam.data : undefined;
  const form = useValidatedForm(setPasswordFormInput, { confirmPassword: "", password: "" });

  const setPasswordMutation = useMutation(
    orpc.auth.setPassword.mutationOptions({
      onError: (mutationError) => toast.error(mutationError.message),
      onSuccess: async () => {
        await releasePushIdentity();
        await resetAfterSessionChanged();
        toast.success("Password updated");
        navigateToTab("/");
      },
    }),
  );

  const handleSubmit = () => {
    if (token === undefined || setPasswordMutation.isPending) {
      return;
    }

    const fields = form.submit();

    if (fields !== null) {
      setPasswordMutation.mutate({ password: fields.password, token });
    }
  };

  if (token === undefined) {
    return <Redirect href="/auth/password-reset" />;
  }

  return (
    <AuthScreen>
      <View>
        <FormField
          {...form.field("password")}
          label="New Password"
          position="first"
          placeholder="******"
          autoCapitalize="none"
          autoComplete="new-password"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => {
            form.focus("confirmPassword");
          }}
          secureTextEntry
        />
        <FormField
          {...form.field("confirmPassword")}
          label="Confirm Password"
          position="last"
          placeholder="******"
          autoCapitalize="none"
          autoComplete="new-password"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={handleSubmit}
          secureTextEntry
        />
      </View>
      <Button onPress={handleSubmit} loading={setPasswordMutation.isPending}>
        Set Password
      </Button>
    </AuthScreen>
  );
};

export default PasswordUpdateScreen;
