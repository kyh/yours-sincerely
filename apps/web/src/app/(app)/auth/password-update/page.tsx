import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { PageContent, PageHeader } from "#/components/layout/page-layout.tsx";
import { SetPasswordForm } from "../_components/auth-form.tsx";
import { NOINDEX } from "#/lib/seo.ts";

export const metadata: Metadata = {
  robots: NOINDEX,
  title: "Set New Password",
};

const Page = async ({ searchParams }: PageProps<"/auth/password-update">) => {
  const { token } = await searchParams;

  if (token === undefined || Array.isArray(token) || token === "") {
    redirect("/auth/password-reset");
  }

  return (
    <>
      <PageHeader title="Set New Password" />
      <PageContent className="flex flex-col gap-5">
        <SetPasswordForm token={token} />
      </PageContent>
    </>
  );
};

export default Page;
