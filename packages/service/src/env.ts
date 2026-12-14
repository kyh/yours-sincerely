import { WEB_ORIGIN } from "@repo/contract/site/site";
import { z } from "zod";

import { resetEmailModeOf, resetEmailWarningOf } from "./auth/password-reset-core.ts";

// WARNING: COOKIE_SECRET stays out of here: auth/session-core.ts parses it failing closed, and an optional copy would be an authentication bypass.
const optionalSetting = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .optional();

export const envSchema = z.object({
  ANTHROPIC_API_KEY: optionalSetting,
  EXPO_ACCESS_TOKEN: optionalSetting,
  RESEND_API_KEY: optionalSetting,
  RESET_LINK_ORIGIN: optionalSetting
    .transform((value) => value ?? WEB_ORIGIN)
    .pipe(z.url())
    .catch(WEB_ORIGIN),
});

export const env = envSchema.parse({
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  RESET_LINK_ORIGIN: process.env.RESET_LINK_ORIGIN,
});

export const RESET_EMAIL_MODE = resetEmailModeOf(
  env.RESEND_API_KEY,
  process.env.NODE_ENV === "production",
);

export const RESET_EMAIL_WARNING = resetEmailWarningOf(RESET_EMAIL_MODE);

/** Logged once at boot: a production server without a key publishes every
    letter unchecked, which is legal but should not happen by accident. */
export const MODERATION_WARNING =
  env.ANTHROPIC_API_KEY === undefined && process.env.NODE_ENV === "production"
    ? "ANTHROPIC_API_KEY is not set: new letters publish without the moderation check"
    : null;
