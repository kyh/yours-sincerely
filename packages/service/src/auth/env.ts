import type { SecretEnv } from "./session-core.ts";

// WARNING: never trim or default these: the bytes of COOKIE_SECRET are the signing key, so a tidied copy logs out every live session.
/** The cookie secrets exactly as set. `session-core.ts` parses them and fails closed. */
export const secretEnv = () => process.env satisfies SecretEnv;

/** Which environment this build runs in, for the cookie's `secure` flag. */
export const nodeEnv = () => process.env.NODE_ENV;
