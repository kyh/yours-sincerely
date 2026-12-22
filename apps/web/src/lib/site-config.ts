import { MOBILE_ANDROID_PACKAGE } from "@repo/contract/site/mobile-identity";
import { SITE, WEB_ORIGIN } from "@repo/contract/site/site";

import { isDevelopment } from "#/lib/env.ts";

const repository = "https://github.com/kyh/yours-sincerely";

export const siteConfig = {
  ...SITE,
  author: { name: "Kaiyu Hsu", url: "https://kyh.io" },
  contactEmail: "kai@kyh.io",
  playStoreUrl: `https://play.google.com/store/apps/details?id=${MOBILE_ANDROID_PACKAGE}`,
  repository,
  url: isDevelopment ? "http://localhost:3000" : WEB_ORIGIN,
};
