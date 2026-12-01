import type { Metadata } from "next";

import { ProsePage } from "#/components/layout/prose-page.tsx";
import { termsPage } from "#/lib/agent/site-pages.ts";
import { pageCardMetadata } from "#/lib/seo.ts";

export const metadata: Metadata = pageCardMetadata("terms");

const Page = () => <ProsePage page={termsPage} />;

export default Page;
