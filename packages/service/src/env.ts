import { SITE, WEB_ORIGIN } from "@repo/contract/site/site";
import { z } from "zod";

import { emailModeOf, emailWarningOf } from "./email/email-core.ts";

// WARNING: COOKIE_SECRET stays out of here: auth/session-core.ts parses it failing closed, and an optional copy would be an authentication bypass.
const optionalSetting = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .optional();

export const envSchema = z.object({
  EXPO_ACCESS_TOKEN: optionalSetting,
  /** Where post reports are emailed. Empty (or malformed) means the site's support address. */
  REPORT_EMAIL_TO: optionalSetting
    .transform((value) => value ?? SITE.supportEmail)
    .pipe(z.email())
    .catch(SITE.supportEmail),
  RESEND_API_KEY: optionalSetting,
  RESET_LINK_ORIGIN: optionalSetting
    .transform((value) => value ?? WEB_ORIGIN)
    .pipe(z.url())
    .catch(WEB_ORIGIN),
});

export const env = envSchema.parse({
  EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN,
  REPORT_EMAIL_TO: process.env.REPORT_EMAIL_TO,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESET_LINK_ORIGIN: process.env.RESET_LINK_ORIGIN,
});

export const EMAIL_MODE = emailModeOf(env.RESEND_API_KEY, process.env.NODE_ENV === "production");

export const EMAIL_WARNING = emailWarningOf(EMAIL_MODE);
