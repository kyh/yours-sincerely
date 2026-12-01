import type { Metadata } from "next";
import Link from "next/link";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { safeNextPath } from "@repo/contract/auth/auth-navigation";

import { AuthForm } from "../_components/auth-form.tsx";
import { NOINDEX } from "#/lib/seo.ts";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Welcome back",
};

const Page = async ({ searchParams }: PageProps<"/auth/sign-in">) => {
  const { next } = await searchParams;

  return (
    <>
      <PageHeader title="Welcome back" />
      <PageContent className="flex flex-col gap-5">
        <AuthForm type="signin" className="mt-2" nextPath={safeNextPath(next)} />
        <p className="px-8 text-center text-xs text-muted-foreground">
          <Link
            href="/auth/sign-up"
            className="underline underline-offset-4 transition hover:text-primary"
          >
            Sign up
          </Link>
          {" · "}
          <Link
            href="/auth/password-reset"
            className="underline underline-offset-4 transition hover:text-primary"
          >
            Forgot password?
          </Link>
        </p>
      </PageContent>
    </>
  );
};

export default Page;
