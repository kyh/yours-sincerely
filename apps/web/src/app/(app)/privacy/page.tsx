import type { Metadata } from "next";

import { ProsePage } from "#/components/layout/prose-page.tsx";
import { privacyPage } from "#/lib/agent/site-pages.ts";
import { pageCardMetadata } from "#/lib/seo.ts";

export const metadata: Metadata = pageCardMetadata("privacy");

const Page = () => <ProsePage page={privacyPage} />;

export default Page;
