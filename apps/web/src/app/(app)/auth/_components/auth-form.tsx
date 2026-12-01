"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  requestPasswordResetInput,
  setPasswordFormInput,
  signInWithPasswordInput,
  signUpInput,
} from "@repo/contract/auth/auth-schema";
import { Button } from "@repo/ui/components/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "#/components/form.tsx";
import { toast } from "@repo/ui/components/sonner";
import { cn } from "cn";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";

import type { SignInWithPasswordInput } from "@repo/contract/auth/auth-schema";
import { resetAfterSessionChanged } from "#/lib/query-policies.ts";
import { orpc } from "#/orpc/browser.ts";

interface AuthFormProps {
  type: "signin" | "signup";
  /** Where to land after a successful sign-in/sign-up. Guarded on the server by
      `safeNextPath` (@repo/contract/navigation), so this is always a path that
      resolves same-origin — never an attacker-supplied redirect target. */
  nextPath: string;
  className?: string;
}

export const AuthForm = ({ className, type, nextPath }: AuthFormProps) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  const enterApp = async () => {
    await resetAfterSessionChanged(queryClient);
    router.replace(nextPath);
  };

  const signInWithPassword = useMutation(
    orpc.auth.signInWithPassword.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: enterApp,
    }),
  );

  const signUp = useMutation(
    orpc.auth.signUp.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: enterApp,
    }),
  );

  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
    resolver: zodResolver(type === "signup" ? signUpInput : signInWithPasswordInput),
  });

  const handleAuthWithPassword = (credentials: SignInWithPasswordInput) => {
    if (type === "signup") {
      signUp.mutate(credentials);
    }

    if (type === "signin") {
      signInWithPassword.mutate(credentials);
    }
  };

  return (
    <Form {...form}>
      <form
        onSubmit={(e) => {
          void form.handleSubmit(handleAuthWithPassword)(e);
        }}
        className={cn("flex flex-col gap-5", className)}
      >
        <div className="-space-y-px">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <input
                    data-test="email-input"
                    required
                    type="email"
                    placeholder="name@example.com"
                    autoCapitalize="none"
                    autoComplete="email"
                    autoCorrect="off"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <input
                    data-test="password-input"
                    required
                    type="password"
                    placeholder="******"
                    autoCapitalize="none"
                    autoComplete={type === "signup" ? "new-password" : "current-password"}
                    autoCorrect="off"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <Button type="submit" loading={signUp.isPending || signInWithPassword.isPending}>
          {type === "signin" ? "Login" : "Sign Up"}
        </Button>
      </form>
    </Form>
  );
};

export const RequestPasswordResetForm = () => {
  const [isSuccess, setIsSuccess] = useState(false);

  const requestPasswordReset = useMutation(
    orpc.auth.requestPasswordReset.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        setIsSuccess(true);
        toast.success("Password reset email sent successfully!");
      },
    }),
  );

  const form = useForm({
    defaultValues: {
      email: "",
    },
    resolver: zodResolver(requestPasswordResetInput),
  });

  const handlePasswordReset = (data: { email: string }) => {
    requestPasswordReset.mutate(data);
  };

  if (isSuccess) {
    return (
      <div className="space-y-4 text-center">
        <div className="rounded-md bg-green-50 p-4 dark:bg-green-900/20">
          <p className="text-sm text-green-800 dark:text-green-200">
            Password reset email sent! Check your inbox and follow the instructions to reset your
            password.
          </p>
        </div>
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        className="grid gap-4"
        onSubmit={(e) => {
          void form.handleSubmit(handlePasswordReset)(e);
        }}
      >
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem className="grid gap-1 space-y-0">
              <FormLabel className="sr-only">Email</FormLabel>
              <FormControl>
                <input
                  required
                  type="email"
                  placeholder="name@example.com"
                  autoCapitalize="none"
                  autoComplete="email"
                  autoCorrect="off"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" loading={requestPasswordReset.isPending}>
          Request Password Reset
        </Button>
      </form>
    </Form>
  );
};

export const SetPasswordForm = ({ token }: { token: string }) => {
  const router = useRouter();
  const queryClient = useQueryClient();

  const setPassword = useMutation(
    orpc.auth.setPassword.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        await resetAfterSessionChanged(queryClient);
        toast.success("Password set successfully!");
        router.push("/");
      },
    }),
  );

  const form = useForm({
    defaultValues: {
      confirmPassword: "",
      password: "",
    },
    resolver: zodResolver(setPasswordFormInput),
  });

  const handleSetPassword = (data: { password: string; confirmPassword: string }) => {
    setPassword.mutate({ password: data.password, token });
  };

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          void form.handleSubmit(handleSetPassword)(e);
        }}
      >
        <div className="-space-y-px">
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>New Password</FormLabel>
                <FormControl>
                  <input
                    required
                    type="password"
                    placeholder="******"
                    autoCapitalize="none"
                    autoComplete="new-password"
                    autoCorrect="off"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="confirmPassword"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Confirm Password</FormLabel>
                <FormControl>
                  <input
                    required
                    type="password"
                    placeholder="******"
                    autoCapitalize="none"
                    autoComplete="new-password"
                    autoCorrect="off"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>
        <Button type="submit" loading={setPassword.isPending}>
          Set Password
        </Button>
      </form>
    </Form>
  );
};
