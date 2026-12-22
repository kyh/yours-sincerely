import type { SecretEnv } from "./session-core.ts";

// WARNING: values stay raw: session-core.ts judges a missing or short secret and fails closed, so never trim or default one here.
/** The cookie secrets and the environment that decides whether a missing one is allowed. */
export const sessionEnv = {
  COOKIE_SECRET: process.env.COOKIE_SECRET,
  COOKIE_SECRET_LEGACY: process.env.COOKIE_SECRET_LEGACY,
  NODE_ENV: process.env.NODE_ENV,
} satisfies SecretEnv;
