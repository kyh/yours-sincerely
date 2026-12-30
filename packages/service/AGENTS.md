# packages/service

The oRPC implementation of `@repo/contract`, the hand-rolled sessions, push and notifications. Root `AGENTS.md` holds everything shared; this file is what only matters here. The `practices-orpc` and `practices-testing` skills link the upstream page behind each convention.

## Implementing the contract

One `os = implement(contract)` in `src/orpc.ts`. Public procedures are `os.<router>.<proc>.handler(...)`; protected ones take `requireUser` on the implementer (`const authed = os.<router>.use(requireUser)`, then `authed.<proc>.handler(...)`), never on the procedure: there it runs after input validation and an anonymous malformed call answers 400, not 401 (`src/auth/orpc-middleware.test.ts` checks every protected procedure). Routers stay plain objects, because `os.<router>.router()` re-applies implementer middleware, so it would run twice; only `root-router.ts` calls `os.router()`, which fails to compile if a procedure is missing or mistyped.

Tests run on plain `node --test`. Relative imports carry `.ts`, and `next/headers.js` / `next/server.js` keep their extension: Next ships no `exports` map and Node adds no extension to a package subpath.

## Tests

`pnpm -F @repo/service test` runs every `src/**/*.test.ts`, one file at a time. A test that needs the database carries `{ skip: dbSuiteSkip }` (`src/test-support/db-suite.test-utils.ts`) and calls the router in-process through `createCaller` / `callerFor` (`src/test-support/router-caller.test-utils.ts`), which runs the real middleware chain. Those tests run against the `test` database (`TEST_POSTGRES_URL`, written by `pnpm db:start`, schema pushed by `pnpm db:push`), report skipped without it, and throw in CI. Each inserts its rows under fresh ids and deletes them in `finally`: nothing truncates, and `post-counters` asserts whole-table drift, which is why files never run in parallel.

The routers write the session cookie through `next/headers`, which throws outside a request scope; `runWithoutCookieScope` absorbs that one error after every database effect has run. Pure logic (`session-core.ts`, `password-reset-core.ts`, `email/email-core.ts`, `expo-push-core.ts`) is dependency-injected and tested with in-memory fakes: read `session-core.ts` before writing a new one.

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

`src/rate-limit/rate-limit.ts` keeps fixed-window counters in the `RateLimit` table (one atomic upsert per attempt) and answers `TOO_MANY_REQUESTS` over a limit. Sign-in and password reset count per account (lowercased email) and per client IP; sign-up and minting an anonymous identity (`createUserIfNotExists`, so every anonymous write path) count per IP. A post report (`flag.reportPost`, which emails moderation) counts per IP and per identity. Buckets hold a hash, never the raw email or IP. An IPv6 address counts against its /56 (`rateLimitIpKey`), since one subscriber can rotate through a whole prefix. The IP comes from `ipAddress()` in `@vercel/functions` (`x-real-ip`, set by Vercel), read in `apps/web` and passed into `createORPCContext`; when it is absent (local dev, tests) the per-IP rules are skipped. Per-IP limits are loose on purpose: a carrier NAT puts many real people behind one address. Closed windows are pruned after the response. A new public write that mints an identity or sends email gets a rule here.

## Env

`src/env.ts` parses the optional keys; `auth/env.ts` hands the cookie secrets over exactly as set (never trimmed: their bytes are the signing key) and `packages/db/src/env.ts` reads `POSTGRES_URL`, each at module level, so every one of them is in `build.env` in `turbo.json` (root `AGENTS.md`, "Tracked constraints").

Without `RESEND_API_KEY`, `auth.requestPasswordReset` writes the reset link to the server's log instead of sending it when `NODE_ENV` is not `production` (so a local reset can be followed headlessly; set `RESET_LINK_ORIGIN` to the local origin to click it), and in production sends and logs nothing, since a logged link is a live login: it returns `PRECONDITION_FAILED` up front, and the server warns once at boot that it sends no email (`emailModeOf` in `src/email/email-core.ts`, `apps/web/src/instrumentation.ts`). `RESET_LINK_ORIGIN` is the exception to "empty disables": empty (or malformed) means the production origin, so emailed links from a local or preview deploy open production unless it is set. Post reports send through the same mode (below).

Notifications need no key of their own — the feed is the `Notification` table (`src/notification`) and push goes through Expo's service (`src/push`), authenticated with `EXPO_ACCESS_TOKEN` when it is set ([Expo: push security](https://docs.expo.dev/push-notifications/sending-notifications/#additional-security)). Once enhanced push security is on in the Expo dashboard, a send without the token is refused with `UNAUTHORIZED`, so the token is in production before that switch flips.

A reply alerts the letter's author and everyone who has replied to it, once each and never the replier (`findReplyRecipients`, `src/post/reply-recipients.ts`). Only people who can open the letter are told: while it is held or hidden that is its author alone, and nobody hears from a writer they blocked. The stored row is the same for all of them; `notification.list` derives `isOwnLetter`, which picks the wording.

## Moderation

`Post.status` is the one visibility rule: `PUBLISHED` shows to everyone, `HELD` (waiting for review) and `HIDDEN` (an admin kept it out) show only to their author. The `Feed` view and `postVisibleTo` read nothing else, and a post that isn't published sends no notification or push. `Post.heldBy` says who took it out of view (`MODEL`, `REPORTS` or `ADMIN`) and `Post.moderationNote` holds the model's `category: reason`; both are admin-only. The writer is never told: `createPost` does not return `status`, and the client celebrates as usual.

Every change goes through one pure state machine, `nextModerationState` (`src/moderation/moderation-state.ts`), and one writer, `applyModeration` (`apply-moderation.ts`), which locks the row and applies the event. There are two automatic sources and two manual events:

- **Model**: `post.createPost` asks an OpenAI model (`openai/gpt-6-luna`) through the Vercel AI Gateway (`moderation.ts`, logic and prompt in `moderation-core.ts`) after the writer's identity is settled and before the insert. A flagged letter is inserted `HELD` by `MODEL`.
- **Reports**: `reportPost` writes the flag through `recordReport`, which in the same transaction holds a published letter once `flagCount` passes `FLAG_HIDE_THRESHOLD` (more than 3 flags that count, where only established flaggers count; see `sql/010-flagger.sql`).
- **Restore** (`admin.restorePost`): back to `PUBLISHED`, clears `heldBy` and the note (unless the model held it: then both stay, as a lesson), and sets every flag on the post resolved and not counting, so the same reports can't hold it again. That is the one place the app writes `countsTowardHide`, and it only ever writes `false`.
- **Dismiss reports** (`admin.dismissReports`): the same to the reports, only while the letter is still showing; CONFLICT once it is held or hidden, so a stale queue never republishes it.
- **Keep hidden** (`admin.hidePost`): `HIDDEN`, keeping `heldBy` (or `ADMIN` if it was showing), and resolves its open flags.

**The model check learns from Restore and Keep hidden.** There is no table of its own: `loadReviews` (`src/moderation/reviews.ts`) reads the decisions off `Post`. A `HIDDEN` letter with a `moderationNote` was kept back; a `PUBLISHED` one still marked `heldBy = MODEL` was shown against the model's hold. Only the note is used, never the letter's text, and deleting the letter forgets it. Once there are reviews, `learningClassifier` (`learning-core.ts`) asks the model twice at the same time, once with the plain prompt and once with the reviews added, and `settleVerdicts` picks:

- The plain answer stands unless a review **in the same category** backs the change: a kept back letter to start holding, a shown one to stop.
- **Showing a letter never loosens `threats`, `self_harm`, `sexual` or `other`**, or a refusal. Those reviews never reach the prompt, and a plain hold there is final whatever the second answer says. Don't move that into the prompt: a prompt can be talked round, this can't.
- A letter hidden after the model let it through has no reason to learn from, so `describeHiddenPost` asks the model for one after the response and marks the letter `ADMIN`. It skips letters older than the check, which the model was never sent.
- A reason was written about an untrusted letter, so `lessonFromReview` cuts it to one short line and drops any with a link, handle or number.
- If the reviews can't be read or the second call fails, the plain answer is used and the log says `[moderation] past reviews not used`.

Use the admin page rather than editing a status in the database: a restore that also clears `heldBy` and the note teaches nothing.

The gateway is reached with the OpenAI SDK pointed at `https://ai-gateway.vercel.sh/v1` (chat completions, structured output). On Vercel it authenticates with the deployment's OIDC token (`@vercel/oidc`, read per request because it rotates), so production and previews need no key; anywhere else `AI_GATEWAY_API_KEY` turns it on ([AI Gateway: OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc)). Locally without a key the check is off.

The check **fails open**: a timeout (4s, no retries), gateway error or unparseable answer publishes the letter, logs `[moderation] check failed` and gives it one second look after the response (`recheckPost`, 20s), which holds it if the model flags it. A reply is pushed only after that second look, and only if it is still published. If the second look fails too, the letter stays up and the log says `[moderation] second look failed`. A production server that is neither on Vercel nor has a key warns once at boot.

A refusal or provider content filter holds the letter. Only refusal **text** counts: OpenAI sends `refusal: null` with an ordinary answer, but the gateway may leave the key out, so a missing one must never read as a refusal.

## Reports are flags with a reason

`flag.reportPost` writes the reporter's `Flag` row (minting an anonymous identity if needed) with a `reason` (the `FlagReason` enum, which must match `FLAG_REASONS` in `@repo/contract/flag/flag-schema`), the details in `comment` and an optional `contactEmail`. A repeat report from the same identity replaces the row's report and sets `resolved` back to false; the `flag_counts_toward_hide` trigger still judges it once, at insert. After the response it emails the report to `REPORT_EMAIL_TO` (empty or malformed means `SITE.supportEmail`), with the reporter's contact address as Reply-To. Without `RESEND_API_KEY` it logs the email outside production and sends nothing in production: the row is the record, the email only a notice, so a failed send is logged and never fails the report. Links in it use `RESET_LINK_ORIGIN`.

## Admin and bans

The `admin` router (`src/admin/admin-router.ts`) backs the web dashboard at `/admin`. Every procedure goes through `requireAdmin` (`src/orpc.ts`): 401 without a session, 403 unless `User.role = 'ADMIN'`, both before input validation. Nothing grants the role from the app: run `UPDATE "User" SET role = 'ADMIN' WHERE email = '…';` against the database. The page answers 404 to everyone else.

A ban sets `User.disabled`. `refuseIfDisabled` (`src/auth/auth-utils.ts`) refuses it with `FORBIDDEN` in `createUserIfNotExists` (so every minting write: letters, comments, likes, flags, blocks), `user.updateUser`, `auth.signInWithPassword` and `auth.signUp`. A ban deliberately leaves the session alone: revoking it would turn the banned person into a fresh anonymous identity that can write again on its next request. Clearing cookies does the same, so a ban stops an identity, not a person. The Review tab (`admin.listReview`) lists `HELD` letters and showing letters with open reports, with every report on each; its Hidden queue lists `HIDDEN` letters. Restore and Keep hidden are the transitions above.
