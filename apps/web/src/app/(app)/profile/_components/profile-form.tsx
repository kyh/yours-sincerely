"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { updateUserInput } from "@repo/contract/user/user-schema";
import { ProfileAvatar } from "#/components/profile-avatar.tsx";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "#/components/form.tsx";
import { Input } from "@repo/ui/components/input";
import { toast } from "@repo/ui/components/sonner";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";

import type { UpdateUserInput } from "@repo/contract/user/user-schema";
import { getAvatarUrl } from "#/lib/avatars.ts";
import { refreshProfileData, refreshWorkspaceIdentity } from "#/lib/query-policies.ts";
import { orpc } from "#/orpc/browser.ts";

interface ProfileFormProps {
  userId: string;
  readonly?: boolean;
}

export const ProfileForm = ({ userId, readonly }: ProfileFormProps) => {
  const queryClient = useQueryClient();

  const {
    data: { user },
  } = useSuspenseQuery(orpc.user.getUser.queryOptions({ input: { userId } }));

  const updateUser = useMutation(
    orpc.user.updateUser.mutationOptions({
      onSuccess: async () =>
        await Promise.all([refreshProfileData(queryClient), refreshWorkspaceIdentity(queryClient)]),
    }),
  );

  const form = useForm({
    defaultValues: {
      displayName: resolveDisplayName(user?.displayName),
    },
    resolver: zodResolver(updateUserInput),
  });

  const onSubmit = (data: UpdateUserInput) => {
    const submitted = form.getValues("displayName");

    const promise = updateUser.mutateAsync(data, {
      onSuccess: () => {
        form.reset(data, { keepValues: form.getValues("displayName") !== submitted });
      },
    });

    toast.promise(promise, {
      error: "Could not update profile. Please try again.",
      loading: "Updating profile...",
      success: "Profile successfully updated",
    });
  };

  return (
    <Form {...form}>
      <form
        onSubmit={(e) => {
          void form.handleSubmit(onSubmit)(e);
        }}
        className="flex flex-col items-center gap-2"
      >
        <ProfileAvatar
          className="size-20"
          src={getAvatarUrl(
            user === undefined ||
              user.displayName === undefined ||
              user.displayName === null ||
              user.displayName === ""
              ? user?.id
              : user.displayName,
          )}
        />
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem noStyles>
              <FormLabel className="sr-only">Display name</FormLabel>
              <FormControl>
                <Input
                  className="enabled:hover:bg-accent rounded px-3 py-1 text-center text-xl font-bold transition"
                  placeholder="Your name"
                  disabled={readonly}
                  {...field}
                  onBlur={() => {
                    field.onBlur();

                    if (form.getFieldState("displayName").isDirty && !updateUser.isPending) {
                      void form.handleSubmit(onSubmit)();
                    }
                  }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
      </form>
    </Form>
  );
};
