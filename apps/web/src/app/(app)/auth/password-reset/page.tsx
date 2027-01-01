import type { Metadata } from "next";
import Link from "next/link";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { RequestPasswordResetForm } from "../_components/auth-form.tsx";
import { NOINDEX } from "#/lib/seo.ts";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Reset Password",
};

const Page = () => (
  <>
    <PageHeader title="Reset password" />
    <PageContent className="flex flex-col gap-5">
      <RequestPasswordResetForm />
      <p className="px-8 text-center text-xs text-muted-foreground">
        Back to{" "}
        <Link
          href="/auth/sign-in"
          className="underline underline-offset-4 transition hover:text-primary"
        >
          Sign in
        </Link>
      </p>
    </PageContent>
  </>
);

export default Page;
