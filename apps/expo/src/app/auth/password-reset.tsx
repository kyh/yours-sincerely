import { View } from "react-native";
import { useRouter } from "expo-router";
import { requestPasswordResetInput } from "@repo/contract/auth/auth-schema";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner-native";

import { AuthScreen } from "#/components/auth/auth-screen.tsx";
import { Button } from "#/components/ui/button.tsx";
import { FormField } from "#/components/auth/form-field.tsx";
import { useValidatedForm } from "#/components/auth/use-validated-form.ts";
import { Text } from "#/components/ui/text.tsx";
import { orpc } from "#/lib/api.tsx";

const PasswordResetScreen = () => {
  const router = useRouter();
  const form = useValidatedForm(requestPasswordResetInput, { email: "" });

  const requestReset = useMutation(
    orpc.auth.requestPasswordReset.mutationOptions({
      onError: (mutationError) => toast.error(mutationError.message),
      onSuccess: () => toast.success("Password reset email sent"),
    }),
  );

  const handleSubmit = () => {
    if (requestReset.isPending) {
      return;
    }

    const input = form.submit();

    if (input !== null) {
      requestReset.mutate(input);
    }
  };

  return (
    <AuthScreen>
      {requestReset.isSuccess ? (
        <View className="gap-4">
          <View className="rounded-md bg-green-50 p-4 dark:bg-green-900/20">
            <Text className="text-center text-sm text-green-800 dark:text-green-200">
              Password reset email sent! Check your inbox and follow the instructions to reset your
              password.
            </Text>
          </View>
          <Button
            variant="outline"
            onPress={() => {
              router.replace("/auth/sign-in");
            }}
          >
            Back to sign in
          </Button>
        </View>
      ) : (
        <>
          <FormField
            {...form.field("email")}
            label="Email"
            placeholder="name@example.com"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="go"
            onSubmitEditing={handleSubmit}
          />
          <Button onPress={handleSubmit} loading={requestReset.isPending}>
            Request Password Reset
          </Button>
        </>
      )}
    </AuthScreen>
  );
};

export default PasswordResetScreen;
