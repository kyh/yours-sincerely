import type { Metadata } from "next";

import { ProsePage } from "#/components/layout/prose-page.tsx";
import { contactPage } from "#/lib/agent/site-pages.ts";
import { pageCardMetadata } from "#/lib/seo.ts";

export const metadata: Metadata = pageCardMetadata("contact");

const Page = () => <ProsePage page={contactPage} />;

export default Page;
