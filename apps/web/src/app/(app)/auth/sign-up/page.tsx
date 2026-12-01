import type { Metadata } from "next";
import Link from "next/link";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { safeNextPath } from "@repo/contract/auth/auth-navigation";

import { AuthForm } from "../_components/auth-form.tsx";
import { NOINDEX } from "#/lib/seo.ts";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Sign Up",
};

const Page = async ({ searchParams }: PageProps<"/auth/sign-up">) => {
  const { next } = await searchParams;

  return (
    <>
      <PageHeader title="Sign up" />
      <PageContent className="flex flex-col gap-5">
        <AuthForm type="signup" className="mt-2" nextPath={safeNextPath(next)} />
        <p className="px-8 text-center text-xs text-muted-foreground">
          By clicking continue, you agree to our{" "}
          <Link
            href="/terms"
            className="underline underline-offset-4 transition hover:text-primary"
          >
            Terms of Use
          </Link>{" "}
          and{" "}
          <Link
            href="/privacy"
            className="underline underline-offset-4 transition hover:text-primary"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </PageContent>
    </>
  );
};

export default Page;
