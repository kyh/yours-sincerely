import { Pressable, View } from "react-native";
import {
  FLAG_REASON_LABELS,
  FLAG_REASONS,
  REPORT_DETAILS_MAX,
  reportPostInput,
} from "@repo/contract/flag/flag-schema";
import { useMutation } from "@tanstack/react-query";
import { cn } from "cn";
import { toast } from "sonner-native";

import { FormField } from "#/components/auth/form-field.tsx";
import { useValidatedForm } from "#/components/auth/use-validated-form.ts";
import { Button } from "#/components/ui/button.tsx";
import { Text } from "#/components/ui/text.tsx";
import { orpc } from "#/lib/api.tsx";
import { ignoreRejection } from "#/lib/ignore-rejection.ts";
import { afterPostFlagged } from "#/lib/query-policies.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";

interface Props {
  postId: string;
  onCancel: () => void;
  onReported: () => void;
}

/** Web's report dialog: a reason, optional details and an optional address
    to follow up on, validated by the schema the server parses with. */
export const ReportForm = ({ postId, onCancel, onReported }: Props) => {
  const { user } = useWorkspaceUser();

  const form = useValidatedForm(reportPostInput, {
    contactEmail: user?.email ?? "",
    details: "",
    postId,
    reason: "",
  });

  const reportPost = useMutation(
    orpc.flag.reportPost.mutationOptions({
      onError: () => toast.error("Could not send your report. Please try again."),
      onSuccess: () => {
        onReported();
        toast.success("Thank you. We'll review this letter shortly.");
        void ignoreRejection(afterPostFlagged());
      },
    }),
  );

  const reason = form.field("reason");

  const handleSubmit = () => {
    if (reportPost.isPending) {
      return;
    }

    const report = form.submit();

    if (report !== null) {
      reportPost.mutate(report);
    }
  };

  return (
    <View className="gap-5 p-6">
      <View className="gap-1.5">
        <Text accessibilityRole="header" className="text-foreground text-base font-medium">
          Report this letter
        </Text>
        <Text className="text-muted-foreground text-sm">
          Tell us what’s wrong. Reports are private: the writer never learns who sent one.
        </Text>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel="What's wrong?" className="gap-1">
        <Text
          className={cn(
            "text-foreground mb-1 text-sm font-medium",
            reason.error !== undefined && "text-destructive",
          )}
        >
          What’s wrong?
        </Text>
        {FLAG_REASONS.map((option) => {
          const checked = reason.value === option;

          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityState={{ checked }}
              className="min-h-11 flex-row items-center gap-3"
              onPress={() => {
                reason.onChangeText(option);
              }}
            >
              <View
                className={cn(
                  "size-5 items-center justify-center rounded-full border",
                  checked ? "border-primary bg-primary" : "border-input",
                )}
              >
                {checked && <View className="bg-primary-foreground size-2 rounded-full" />}
              </View>
              <Text className="text-foreground text-sm">{FLAG_REASON_LABELS[option]}</Text>
            </Pressable>
          );
        })}
        {reason.error !== undefined && (
          <Text accessibilityRole="alert" className="text-destructive text-sm">
            {reason.error}
          </Text>
        )}
      </View>
      <FormField
        {...form.field("details")}
        label="Details"
        placeholder="Anything that helps us understand"
        maxLength={REPORT_DETAILS_MAX}
        multiline
        textAlignVertical="top"
        className="min-h-20"
      />
      <FormField
        {...form.field("contactEmail")}
        label="Your email (optional)"
        placeholder="Only if you'd like us to follow up"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        returnKeyType="send"
        onSubmitEditing={handleSubmit}
      />
      <View className="flex-row justify-end gap-2">
        <Button variant="outline" onPress={onCancel}>
          Cancel
        </Button>
        <Button variant="destructive" onPress={handleSubmit} loading={reportPost.isPending}>
          Send report
        </Button>
      </View>
    </View>
  );
};
