import { contract } from "@repo/contract";
import { SESSION_COOKIE_NAME } from "@repo/contract/auth/auth-schema";
import { db } from "@repo/db/drizzle-client";
import { implement, ORPCError, os as builder } from "@orpc/server";
import { getCookie } from "@orpc/server/helpers";

import { authenticateRequestSession } from "./auth/session.ts";
import { findSessionUser } from "./auth/session-user.ts";

/**
 * Builds the per-request context: the database, the client IP the rate limits key
 * on, plus the caller's user when a session cookie resolves to one.
 *
 * Callers supply headers and the IP rather than having them read here, so the same
 * code serves the route handler and the in-process RSC router client, which have no
 * shared request object, and this package stays free of the host's IP API.
 *
 * @see https://orpc.dev/docs/context
 */
export const createORPCContext = async (opts: {
  clientIp: string | undefined;
  headers: Headers;
}) => {
  const sessionValue = getCookie(opts.headers, SESSION_COOKIE_NAME);

  const sessionUser = await authenticateRequestSession(
    sessionValue,
    async (userId) => await findSessionUser(db, userId),
  );

  return { clientIp: opts.clientIp, db, user: sessionUser };
};

export type ORPCContext = Awaited<ReturnType<typeof createORPCContext>>;

/**
 * Implements `@repo/contract`. Routers are plain objects of
 * `os.<router>.<procedure>` implementations; only `root-router.ts` calls
 * `os.router()`, which fails to compile if a contract procedure is missing or
 * mistyped. A router-level `.router()` would re-apply implementer middleware.
 */
export const os = implement(contract).$context<ORPCContext>();

const base = builder.$context<ORPCContext>();

/**
 * Requires a session, and narrows `context.user` to non-nullable for the
 * handler. Pairs with `protectedBase`.
 *
 * Apply it on the implementer (`os.<router>.use(requireUser)`), where it runs
 * before input validation. Used on the procedure, it runs after input
 * validation, so an anonymous malformed call answers 400, not 401.
 *
 * @see https://orpc.dev/docs/contract/implementation
 */
export const requireUser = base.middleware(async ({ context, next }) => {
  if (!context.user) {
    throw new ORPCError("UNAUTHORIZED");
  }

  return await next({
    context: {
      user: context.user,
    },
  });
});

/**
 * Requires a session whose user has `role = 'ADMIN'`. Pairs with the `admin`
 * contract. An anonymous call answers 401 like `requireUser`; anyone else signed
 * in answers 403. Apply it on the implementer for the same reason.
 */
export const requireAdmin = base.middleware(async ({ context, next }) => {
  if (!context.user) {
    throw new ORPCError("UNAUTHORIZED");
  }

  if (context.user.role !== "ADMIN") {
    throw new ORPCError("FORBIDDEN");
  }

  return await next({
    context: {
      user: context.user,
    },
  });
});
