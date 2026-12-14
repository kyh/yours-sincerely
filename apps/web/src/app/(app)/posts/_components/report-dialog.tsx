"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  FLAG_REASON_LABELS,
  FLAG_REASONS,
  REPORT_DETAILS_MAX,
  reportPostInput,
} from "@repo/contract/flag/flag-schema";
import { Button } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@repo/ui/components/radio-group";
import { ResponsiveDialog, ResponsiveDialogContent } from "@repo/ui/components/responsive-dialog";
import { toast } from "@repo/ui/components/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";

import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "#/components/form.tsx";
import { afterPostFlagged } from "#/lib/query-policies.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { orpc } from "#/orpc/browser.ts";
import { useIdentityScope } from "./use-identity-scope.ts";

interface ReportFormProps {
  postId: string;
  onCancel: () => void;
  onReported: () => void;
}

const ReportForm = ({ postId, onCancel, onReported }: ReportFormProps) => {
  const queryClient = useQueryClient();
  const user = useWorkspaceUser();
  const identityScope = useIdentityScope();

  const form = useForm({
    defaultValues: { contactEmail: user?.email ?? "", details: "", postId },
    resolver: zodResolver(reportPostInput),
  });

  const reportPost = useMutation(
    orpc.flag.reportPost.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        onReported();
        toast.success("Thank you. We'll review this letter shortly.");
        void afterPostFlagged(queryClient);
      },
      scope: identityScope,
    }),
  );

  return (
    <Form {...form}>
      <form
        className="flex min-h-0 flex-col gap-5 overflow-y-auto"
        onSubmit={(e) => {
          void form.handleSubmit((report) => {
            reportPost.mutate(report);
          })(e);
        }}
      >
        <header className="flex flex-col gap-1.5">
          <h2 className="text-base leading-none font-medium">Report this letter</h2>
          <p className="text-muted-foreground text-sm">
            Tell us what’s wrong. Reports are private: the writer never learns who sent one.
          </p>
        </header>
        <FormField
          control={form.control}
          name="reason"
          render={({ field }) => (
            <FormItem noStyles className="flex flex-col gap-2">
              <FormLabel>What’s wrong?</FormLabel>
              <FormControl>
                <RadioGroup
                  className="gap-2.5"
                  name={field.name}
                  value={field.value ?? null}
                  onValueChange={(value) => {
                    field.onChange(value);
                  }}
                >
                  {FLAG_REASONS.map((reason) => (
                    <label
                      key={reason}
                      className="flex cursor-pointer items-center gap-2.5 text-sm"
                    >
                      <RadioGroupItem value={reason} />
                      {FLAG_REASON_LABELS[reason]}
                    </label>
                  ))}
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="details"
          render={({ field }) => (
            <FormItem noStyles className="flex flex-col gap-2">
              <FormLabel>Details</FormLabel>
              <FormControl>
                <textarea
                  className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-invalid:border-destructive dark:bg-input/30 min-h-24 w-full resize-y rounded-md border bg-transparent px-2.5 py-2 text-base shadow-xs outline-none focus-visible:ring-3 md:text-sm"
                  maxLength={REPORT_DETAILS_MAX}
                  placeholder="Anything that helps us understand (optional unless you chose “Something else”)"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="contactEmail"
          render={({ field }) => (
            <FormItem noStyles className="flex flex-col gap-2">
              <FormLabel>Your email (optional)</FormLabel>
              <FormControl>
                <Input type="email" autoComplete="email" placeholder="you@example.com" {...field} />
              </FormControl>
              <FormDescription className="text-xs">
                Only if you’d like us to follow up with you.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        <footer className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" loading={reportPost.isPending}>
            Send report
          </Button>
        </footer>
      </form>
    </Form>
  );
};

interface ReportDialogProps {
  postId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The report form, in a dialog on desktop and a drawer below it. The popup
    unmounts once closed, so every report starts from a clean form. */
export const ReportDialog = ({ postId, open, onOpenChange }: ReportDialogProps) => (
  <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
    <ResponsiveDialogContent
      title="Report this letter"
      description="Tell us what's wrong with this letter"
    >
      <ReportForm
        postId={postId}
        onCancel={() => {
          onOpenChange(false);
        }}
        onReported={() => {
          onOpenChange(false);
        }}
      />
    </ResponsiveDialogContent>
  </ResponsiveDialog>
);
