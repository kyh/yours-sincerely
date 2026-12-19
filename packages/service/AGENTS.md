# packages/service

The oRPC implementation of `@repo/contract`, the hand-rolled sessions, push and notifications. Root `AGENTS.md` holds everything shared; this file is what only matters here. The `practices-orpc` and `practices-testing` skills link the upstream page behind each convention.

## Implementing the contract

One `os = implement(contract)` in `src/orpc.ts`. Public procedures are `os.<router>.<proc>.handler(...)`; protected ones take `requireUser` on the implementer (`const authed = os.<router>.use(requireUser)`, then `authed.<proc>.handler(...)`), never on the procedure: there it runs after input validation and an anonymous malformed call answers 400, not 401 (`src/auth/orpc-middleware.test.ts` checks every protected procedure). Routers stay plain objects, because `os.<router>.router()` re-applies implementer middleware, so it would run twice; only `root-router.ts` calls `os.router()`, which fails to compile if a procedure is missing or mistyped.

Tests run on plain `node --test`. Relative imports carry `.ts`, and `next/headers.js` / `next/server.js` keep their extension: Next ships no `exports` map and Node adds no extension to a package subpath.

## Tests

`pnpm -F @repo/service test` runs every `src/**/*.test.ts`, one file at a time. A test that needs the database carries `{ skip: dbSuiteSkip }` (`src/test-support/db-suite.test-utils.ts`) and calls the router in-process through `createCaller` / `callerFor` (`src/test-support/router-caller.test-utils.ts`), which runs the real middleware chain. Those tests run against the `test` database (`TEST_POSTGRES_URL`, written by `pnpm db:start`, schema pushed by `pnpm db:push`), report skipped without it, and throw in CI. Each inserts its rows under fresh ids and deletes them in `finally`: nothing truncates, and `post-counters` asserts whole-table drift, which is why files never run in parallel.

The routers write the session cookie through `next/headers`, which throws outside a request scope; `runWithoutCookieScope` absorbs that one error after every database effect has run. Pure logic (`session-core.ts`, `password-reset-core.ts`, `expo-push-core.ts`) is dependency-injected and tested with in-memory fakes: read `session-core.ts` before writing a new one.

## Sessions are hand-rolled, not Supabase Auth

Sessions are a signed cookie: `base64({user, iat})` signed with `COOKIE_SECRET` via `cookie-signature`. Implementation: `src/auth/session.ts`.

**Why:**

1. **Anonymous-first identity.** Writing a letter requires no account. The server mints a credential-less `User` row on first write (`src/auth/auth-utils.ts`, `createUserIfNotExists`) and hands back a session. A stock auth provider has no model for "a user with no credentials, created as a side effect of a POST" — and this is the product's core act, not an edge case.
2. **Sessions NEVER expire.** This is deliberate and load-bearing — not an oversight, and not a security gap to close. **Do not add a timeout, an idle expiry, or a shorter max age.** A user who wrote letters anonymously years ago must still own them, and the legacy cookies carried forward by the native app have no expiry semantics at all. The 400-day cookie `maxAge` is the browser's hard ceiling, refreshed by sliding renewal (`renewSessionIfStale`) — a workaround for a browser limit, **not** a session lifetime.
3. **Revocation is a different thing, and it exists.** `sessionEpoch` on the user row lets us invalidate a user's outstanding sessions on demand ("sign out everywhere"). That is desirable and orthogonal to (2) — revocation is deliberate; expiry is not.
4. **Signer rotation must not log anyone out.** `COOKIE_SECRET_LEGACY` is a comma-separated list of secrets accepted for verification only. This is what makes the live Capacitor→Expo identity migration survivable — the native app carries the legacy cookie forward verbatim.

**Consequences:** we own the security of this code. Any change to the cookie payload shape must stay backward-compatible with cookies already in the wild, or it is a mass logout.

**Rejected:** Supabase Auth — no anonymous-user model that fits (1); migrating would orphan every existing anonymous author from their letters.

**Sign-up upgrades the anonymous user in place.** When a session exists, `auth.signUp` sets email and password on the current user rather than minting one, so pre-sign-up letters and likes stay theirs.

## Stored emails keep their casing; lookup is exact first

`findUserByEmail` (`src/auth/email-identity.ts`) backs sign-in and password reset: exact match first, then `lower(email)` only when that names ONE account. Accounts that differ only in case exist, and only an exact match reaches either.

**Nothing rewrites a stored address's case** — no backfill, no lowercase on write (`emailAddress` in `packages/contract/src/auth/auth-schema.ts` only trims). Every earlier deploy looks up by exact match, so the moment a stored casing changes, a rollback locks its owner out of the casing they have always used. Lowercasing stored rows and a unique index on `lower(email)` wait until the exact-first lookup is past any rollback horizon and a person has merged the case-twins. Until then `isEmailTaken` refuses new case-duplicates and `User_email_lower_idx` stays non-unique.

## Rate limits

`src/rate-limit/rate-limit.ts` keeps fixed-window counters in the `RateLimit` table (one atomic upsert per attempt) and answers `TOO_MANY_REQUESTS` over a limit. Sign-in and password reset count per account (lowercased email) and per client IP; sign-up and minting an anonymous identity (`createUserIfNotExists`, so every anonymous write path) count per IP. Buckets hold a hash, never the raw email or IP. An IPv6 address counts against its /56 (`rateLimitIpKey`), since one subscriber can rotate through a whole prefix. The IP comes from `ipAddress()` in `@vercel/functions` (`x-real-ip`, set by Vercel), read in `apps/web` and passed into `createORPCContext`; when it is absent (local dev, tests) the per-IP rules are skipped. Per-IP limits are loose on purpose: a carrier NAT puts many real people behind one address. Closed windows are pruned after the response. A new public write that mints an identity or sends email gets a rule here.

## Env

`src/env.ts` parses the optional keys; `auth/session.ts` reads the cookie secrets and `packages/db` reads `POSTGRES_URL`, each at module level, so every one of them is in `build.env` in `turbo.json` (root `AGENTS.md`, "Tracked constraints").

Without `RESEND_API_KEY`, `auth.requestPasswordReset` writes the reset link to the server's log instead of sending it when `NODE_ENV` is not `production` (so a local reset can be followed headlessly; set `RESET_LINK_ORIGIN` to the local origin to click it), and in production sends and logs nothing, since a logged link is a live login: it returns `PRECONDITION_FAILED` up front, and the server warns once at boot that it sends no email (`resetEmailModeOf` in `src/auth/password-reset-core.ts`, `apps/web/src/instrumentation.ts`). `RESET_LINK_ORIGIN` is the exception to "empty disables": empty (or malformed) means the production origin, so emailed links from a local or preview deploy open production unless it is set.

Notifications need no key of their own — the feed is the `Notification` table (`src/notification`) and push goes through Expo's service (`src/push`), authenticated with `EXPO_ACCESS_TOKEN` when it is set ([Expo: push security](https://docs.expo.dev/push-notifications/sending-notifications/#additional-security)). Once enhanced push security is on in the Expo dashboard, a send without the token is refused with `UNAUTHORIZED`, so the token is in production before that switch flips.

## Admin and bans

The `admin` router (`src/admin/admin-router.ts`) backs the web dashboard at `/admin`. Every procedure goes through `requireAdmin` (`src/orpc.ts`): 401 without a session, 403 unless `User.role = 'ADMIN'`, both before input validation. Nothing grants the role from the app: run `UPDATE "User" SET role = 'ADMIN' WHERE email = '…';` against the database. The page answers 404 to everyone else.

A ban sets `User.disabled`. `refuseIfDisabled` (`src/auth/auth-utils.ts`) refuses it with `FORBIDDEN` in `createUserIfNotExists` (so every minting write: letters, comments, likes, flags, blocks), `user.updateUser`, `auth.signInWithPassword` and `auth.signUp`. A ban deliberately leaves the session alone: revoking it would turn the banned person into a fresh anonymous identity that can write again on its next request. Clearing cookies does the same, so a ban stops an identity, not a person. Reports are `Flag` rows; the dashboard groups them by letter. Dismissing sets `resolved` and clears `countsTowardHide`, so the existing update trigger drops them from `Post.flagCount` and a letter they auto-hid comes back. That is the one place the app writes `countsTowardHide`, and it only ever writes `false`.
