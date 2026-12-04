import { defineMeta, oc } from "@orpc/contract";

export { oc as protectedBase, oc as publicBase } from "@orpc/contract";

/** What a procedure's answer can do to the caller's session cookie. */
type SessionEffect = "mints" | "replaces";

const [sessionEffect, readSessionEffect] = defineMeta(
  "sessionEffect",
  (incoming: SessionEffect) => incoming,
);

export { readSessionEffect };

/**
 * The kinds of procedure, so each contract line says which one it is. All of them
 * are plain `oc`: they declare no errors, because a declared code marks every
 * matching refusal `defined`, which would change what the wire already carries.
 * The session kinds only add a `sessionEffect` meta, which never reaches the wire.
 *
 * - `publicBase`: no session needed; `context.user` is still the caller's when they
 *   are signed in.
 * - `protectedBase`: needs a session. `@repo/service` implements it with
 *   `os.<router>.use(requireUser)`, on the implementer, where it runs before input
 *   validation: an anonymous call answers 401, never 400.
 * - `mintingBase`: public, and a caller with no session gets an anonymous user
 *   minted and its cookie set (`createUserIfNotExists` in `@repo/service`).
 * - `signInBase`: public, and answers with a new session cookie.
 * - `signOutBase`: protected, and answers with the session cleared.
 *
 * Clients serialize the three session kinds against each other and against every
 * other call: see `SESSION_PROCEDURE_PATHS` (`@repo/contract/client/session-procedures`).
 */
export const mintingBase = oc.meta(sessionEffect("mints"));
export const signInBase = oc.meta(sessionEffect("replaces"));
export const signOutBase = oc.meta(sessionEffect("replaces"));
