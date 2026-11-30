# Agent Instructions

Anonymous love letters app with disappearing ink. T3 Turbo stack + Supabase (as the
Postgres host — see "Architecture decisions" before assuming anything else about it).

## Agent-driven development

`AGENTS.md` is the tool-agnostic guide: provisioning that actually works from a fresh
clone, how to verify a change end-to-end (`pnpm verify` plus a browser recipe against the
real UI), and which surfaces an agent can check at runtime at all. **Read it before
starting work**; it is meant to be run, not skimmed. This file stays the Claude-facing
reference for conventions and for the architecture decisions below — the two do not
duplicate each other.

## Stack

- **Monorepo**: pnpm + Turborepo
- **Web**: Next.js (App Router, Turbopack), Tailwind v4, oRPC
- **Mobile**: Expo / React Native (`apps/expo`) — the shipping native app
- **Legacy mobile**: Capacitor (`apps/mobile`) — superseded WebView shell, plus the
  `@capacitor/*` runtime inside `apps/web` (see "Architecture decisions"). Do not add
  features; do not delete either without reading "Architecture decisions" first.
- **DB**: Postgres (Supabase) + Drizzle ORM
- **Auth**: hand-rolled signed-cookie sessions (`packages/service/src/auth/session.ts`).
  **Not Supabase Auth.** Supabase is the Postgres host and local CLI only.
  Read "Architecture decisions" before changing anything here.
- **Notifications**: in-house feed (`Notification` table, `packages/service/src/notification`)
  - Expo push (`packages/service/src/push`). No third-party service.
- **Hosting**: Vercel

## Structure

```
apps/
  web/         # Next.js web app
  expo/        # iOS/Android native app (Expo) — the one that ships
  mobile/      # Legacy Capacitor shell — superseded, pending removal. Its Android
               # applicationId still matches the live Play Store package, so it is
               # the only source that can rebuild the legacy Android artifact.
packages/
  contract/    # SHARED domain: zod schemas + pure rules used by BOTH web and expo,
               # and the oRPC contract both clients type against.
               # Shared domain logic belongs HERE, not duplicated per-platform.
  db/          # Drizzle schema, Postgres client
  service/     # oRPC implementation of the contract + auth/session, push, notifications
  ui/          # shadcn-ui components (web only)
```

**Contract-first API.** `@repo/contract` is the single source of truth for the wire: each
router has `src/<router>/<router>-contract.ts`, built on `publicBase` / `protectedBase` from
`base.ts` (both plain `oc`: they name the kind of procedure and declare no errors), and
`src/index.ts` assembles them into `contract`. A new procedure starts in its contract.
Its zod inputs, with the constants and rules that travel with them, live beside it in
`src/<router>/<router>-schema.ts`, exported as `@repo/contract/<router>/<router>-schema` so a
form validates with the schema the server does. Pure rules both clients share, not wire,
sit in the folder of the domain they belong to (`post/post-content.ts`, `user/user-calendar.ts`,
`like/like-cache.ts`, …); rules with no router go in `site/` or `client/`. Only `index.ts`,
`base.ts`, `server-date.ts` and `in-sequence.ts` stay at the root. Each module is its own subpath export. Outputs are `type<T>()` over wire interfaces
written in the contract: compile-time only, no runtime validation, and never a `@repo/db`
type, because Expo compiles the contract. `@repo/service` implements it with one
`os = implement(contract)` in `src/orpc.ts`: public procedures are
`os.<router>.<proc>.handler(...)`; protected ones take `requireUser` on the implementer
(`const authed = os.<router>.use(requireUser)`, then `authed.<proc>.handler(...)`), never on
the procedure: there it runs after input validation and an anonymous malformed call answers
400, not 401 (`src/auth/orpc-middleware.test.ts` checks every protected procedure). Routers
stay plain objects, because `os.<router>.router()` re-applies implementer middleware, so it
would run twice; only `root-router.ts` calls `os.router()`, which fails to compile if a
procedure is missing or mistyped. Clients type against `ContractClient` / `RouterInputs` /
`RouterOutputs` (plus `FeedPost`, `FeedFilters`) from `@repo/contract`; only the web route
handler and RSC caller import `@repo/service`, and lint bans it from `apps/expo` outright.

## Commands

```bash
pnpm dev              # All packages (turbo run)
pnpm dev:web          # Web only
pnpm dev:expo         # Expo only
pnpm bootstrap --yes  # Provision: .env from .env.example, db:start, db:push, db:seed; re-runnable
pnpm db:start         # Local Supabase, native; writes POSTGRES_URL into .env.database
pnpm db:stop          # Stop Supabase
pnpm db:reset         # Reset DB
pnpm db:push          # Push schema to local
pnpm db:push-remote   # Push schema to production
pnpm db:seed          # Perf fixture — large, skips if already seeded, no signable accounts
pnpm verify           # typecheck + lint + format + test + build — mirrors CI, run before commit
pnpm lint             # oxlint (NOT ESLint) via ultracite presets incl. landmines, every rule an error
pnpm format           # oxfmt --check (use format:fix to write)
pnpm typecheck        # TypeScript
pnpm test             # node:test suites (turbo run test)
pnpm build            # Build all
```

## DB (packages/db)

```bash
pnpm -F db studio     # Drizzle Studio
pnpm -F db seed       # Run seed script
pnpm -F db apply-sql  # Re-apply sql/ only (push already does this)
```

**Local Supabase runs natively, one database per git branch.** `pnpm db:start` is two
stock CLI calls: `supabase start` on the native runtime (`[experimental] stack` in
`supabase/config.toml`, Postgres only), then `supabase status --env` into `.env.database` with
`DB_URL` renamed to `POSTGRES_URL`. The `with-env` scripts load `.env.database` before `.env`,
so it wins. Each branch and worktree gets its own database on its own port, so a new
branch starts EMPTY: `pnpm db:push`. Never pin a port in `config.toml`: a second branch's
stack then fails to bind. AGENTS.md → Local Supabase has the rest.

**The schema is declared, not migrated. There are no migrations.** It has two halves,
and `pnpm db:push` applies both, in this order:

1. `src/drizzle-schema.ts` — tables, columns, indexes. `drizzle-kit push` syncs these,
   except an index redefined under its old name (below).
2. `sql/*.sql` — functions, triggers, grants, **and views**. `src/apply-sql.ts` runs
   every file, in filename order, in one transaction. Every file is idempotent; it
   re-runs on every push. See `sql/README.md`.

`pnpm db:push` is therefore the whole deploy, and `pnpm db:reset` is
`supabase db reset && push && seed`. Nothing is replayed, so no migration history can
drift from the schema.

Schema facts the code no longer spells out in comments (landmines bans them):

- `$defaultFn` / `$onUpdate` columns run in drizzle, not Postgres: they carry no DB default, so
  a raw SQL `INSERT` must supply them, and an `UPDATE` made by a trigger leaves `updatedAt` alone.
- `drizzle.config.ts` and `src/apply-sql.ts` both resolve their URL through
  `src/connection-url.ts` (transaction-pooler port 6543 rewritten to session mode 5432): DDL
  never goes through the transaction pooler, and the two halves of a push must reach the same
  database.
- User stats are the `getUserStats(text)` function in `sql/040-user-stats.sql`, not a view: the
  old `UserStats` view computed every user's streaks per call. Deleting a view from
  `drizzle-schema.ts` makes push drop it; changing one does nothing (below).
- `drizzle-client.ts`'s pool (`max: 10`, `idle_timeout: 5`, `prepare: false`) matches what
  production runs on Vercel Fluid against Supabase's pooler; change it only with load numbers
  (GitHub issue #120).

The LOCAL `push` runs `drizzle-kit push --force` so a headless run cannot hang on the TTY
confirmation prompt. `--force` accepts data-loss statements without asking, which is fine
against a disposable local database and is why `push:remote` deliberately does **not** carry
it — production stays interactive.

`push:remote` prints the plan (`drizzle-kit push --explain`) and applies only after a typed
`yes`. Not carrying `--force` is not enough: drizzle-kit only prompts for statements it
classes as data loss, and applies everything else — `DISABLE ROW LEVEL SECURITY`, index and
constraint recreates — without asking. No stdin, no apply.

**Order schema changes against the Vercel deploy so any build you might roll back to still
runs.** Schema that new code needs (a column it writes, an FK cascade it relies on) lands
_before_ the deploy. Schema that old code still names goes only _after_ production serves
code that no longer uses it. A column stays declared until no build inside the rollback
window declares it: drizzle names every declared column in each INSERT and each whole-row
SELECT, so a rollback onto a dropped column fails every anonymous write and, in a build that
loads the whole `User` row per request, every route. Verified on a scratch database. A table
that old code names in one query can go sooner, if the PR's rollback steps recreate it.

**Lock-heavy DDL on a live table runs by hand first, so `push:remote` plans none of it.**
Supavisor drops the `lock_timeout` that `drizzle.config.ts` asks for, so push's own
`ALTER`/`DROP` queues behind one slow reader and stalls every query behind it. Wrap the
statements in `BEGIN; SET LOCAL lock_timeout = '5s'; … COMMIT;` and retry on a timeout.
One table per transaction where atomicity allows: a lock already taken is held while a
later statement waits out its timeout. Add a foreign key `NOT VALID`, then
`VALIDATE CONSTRAINT` outside that transaction; push does not diff validation. Drop an
index `CONCURRENTLY`.

**`drizzle-kit push` does NOT diff a view's body.** This is the trap. It creates a view
that is missing and drops one deleted from the schema file, but when the name already
exists it emits _nothing_, however much the SELECT changed — exit 0, no warning.
Verified against a production-shaped database. So: **any view is declared `.existing()`
in `drizzle-schema.ts` (for column types only) and its DDL lives in `sql/090-views.sql`.**
A view written with `.as(...)` will silently rot in production while push reports
success. `main` shipped a `Feed` whose drizzle copy had already drifted from the
deployed view (it was missing `AND p."parentId" IS NULL`, which would have put every
comment in the feed); it never broke anything _only_ because push ignored it.

Corollary: **reverting a view in `drizzle-schema.ts` rolls nothing back.** Reverting
`sql/090-views.sql` and pushing does, because 090 drops and recreates the view on every
push.

**Push has the same blind spot for indexes. Never change an index definition in place;
rename it.** drizzle-kit 1.0.0-rc.4 skips, in push mode only, an index whose name is
unchanged but whose `WHERE` changed, or whose columns, order, direction or opclass
changed at the same column count: `No changes detected`, exit 0. Verified on a scratch
database. Renamed, push asks "rename or create": answer **create** (`DROP` + `CREATE`);
rename emits only `ALTER INDEX ... RENAME` and silently discards the new definition. Details
and the production drift check are in `sql/README.md`.

The old `generate`/`migrate` scripts are gone, which retired the standing footgun that
generate emitted `DROP TABLE "auth"."users" CASCADE` into every migration (an artifact
of `schemaFilter: ["public"]` hiding Supabase's `auth` schema). `push` never had that
bug — verified, it emits no `auth` DDL.

## Testing

Test runner is Node's built-in `node:test` + `node:assert/strict`.

- `pnpm test` — unit suites (`*.test.ts`), no I/O, runs in CI.
- `pnpm -F @repo/service test:db` — integration suites (`*.integration.ts`) against a local
  Supabase. Not run in CI (CI has no Supabase). Needs `COOKIE_SECRET` of at least 32
  chars, and an `auth.users` table for the legacy-rescue suite (local Supabase has one; a
  bare Postgres does not). Runs with `--test-concurrency=1`: the files share one database
  and `post-counters` asserts whole-table drift, so parallel files race it.

The pattern to follow for anything with I/O: extract a pure, dependency-injected core
(`*-core.ts`) and test it with in-memory fakes. The exemplars are
`apps/expo/src/lib/legacy-session-migration-core.ts` and
`packages/service/src/auth/session-core.ts` — read one before writing new tests.

Test globs in package.json scripts MUST stay single-quoted (`'src/**/*.test.ts'`) so
/bin/sh cannot expand them and silently narrow the test run.

Relative imports inside `packages/contract` end in `.ts`: the expo suite loads it under
plain `node --test`, whose type stripping resolves no extensionless specifier.

## Architecture decisions — do not reverse

These look like anti-patterns from the outside. They are deliberate, and each one has a
failure mode that is silent and severe. Read this section before "fixing" any of them.

### Sessions are hand-rolled, not Supabase Auth

Sessions are a signed cookie: `base64({user, iat})` signed with `COOKIE_SECRET` via
`cookie-signature`. Implementation: `packages/service/src/auth/session.ts`.

**Why:**

1. **Anonymous-first identity.** Writing a letter requires no account. The server mints a
   credential-less `User` row on first write (`packages/service/src/auth/auth-utils.ts`,
   `createUserIfNotExists`) and hands back a session. A stock auth provider has no model
   for "a user with no credentials, created as a side effect of a POST" — and this is the
   product's core act, not an edge case.
2. **Sessions NEVER expire.** This is deliberate and load-bearing — not an oversight, and
   not a security gap to close. **Do not add a timeout, an idle expiry, or a shorter max
   age.** A user who wrote letters anonymously years ago must still own them, and the
   legacy cookies carried forward by the native app have no expiry semantics at all. The
   400-day cookie `maxAge` is the browser's hard ceiling, refreshed by sliding renewal
   (`renewSessionIfStale`) — a workaround for a browser limit, **not** a session lifetime.
3. **Revocation is a different thing, and it exists.** `sessionEpoch` on the user row lets
   us invalidate a user's outstanding sessions on demand ("sign out everywhere"). That is
   desirable and orthogonal to (2) — revocation is deliberate; expiry is not.
4. **Signer rotation must not log anyone out.** `COOKIE_SECRET_LEGACY` is a
   comma-separated list of secrets accepted for verification only. This is what makes the
   live Capacitor→Expo identity migration survivable — the native app carries the legacy
   cookie forward verbatim.

**Consequences:** we own the security of this code. Any change to the cookie payload shape
must stay backward-compatible with cookies already in the wild, or it is a mass logout.

**Rejected:** Supabase Auth — no anonymous-user model that fits (1); migrating would orphan
every existing anonymous author from their letters.

### The Supabase Data API is OFF — that is why there are no RLS policies

There is not a single RLS policy in this repo, and that is correct: nothing can reach the
tables except `packages/service`, which holds the Postgres connection directly.

**If anyone re-enables the Data API (PostgREST), every table in `public` becomes directly
readable and writable with the anon key, bypassing all of `packages/service`** — every
authorization check, rate limit, and input cap in the oRPC layer becomes optional. Turning
it on without first writing RLS policies for every table is a full data breach, not a
config change.

### Legacy Capacitor runtime in `apps/web` is load-bearing

`apps/web` still depends on `@capacitor/app`, `@capacitor/core`, `@capacitor/splash-screen`
and mounts `apps/web/src/components/providers/capacitor-bridge.tsx` in the root layout.
**Do not remove them.** The legacy Capacitor app is a _remote WebView_ pointed at production
web — it runs `apps/web`'s JavaScript live on users' phones today. The bridge hides its
splash screen (`launchAutoHide: false` makes `SplashScreen.hide()` mandatory) and wires the
Android back button. Removing it strands every remaining legacy install on a permanent
splash screen. Gated on store-rollout data; tracked as GitHub issue #72.

`apps/expo/src/lib/legacy-session-migration*.ts` is the identity-upgrade path off that app.
It must survive.

### `apps/mobile` cannot be deleted yet either — the Android id still matches

It is tempting to delete `apps/mobile` on the grounds that its `appId`
(`com.kyh.yourssincerely`) does not match the live iOS bundle
(`com.tehkaiyu.yourssincerely`). That reasoning is **only true for iOS**.

On Android it is the opposite: `apps/mobile/android/app/build.gradle` declares
`applicationId "com.kyh.yourssincerely"`, which is **exactly** `MOBILE_ANDROID_PACKAGE` in
`packages/contract/src/site/mobile-identity.ts` — the live Play Store package. So `apps/mobile`
is the only source in the repo that can rebuild the shipped legacy **Android** app, and
the release gate (GitHub issue #125) still has its store-delivered Capacitor → Expo
identity check open on physical phones (the emulator journey passed; the Play-delivered
phone upgrade is pending). Delete it only once that gate is closed (or once
it is agreed the store build alone is enough — `docs/phone-testing.md` says the upgrade test
installs the public store build, which would make deletion safe). Tracked as GitHub issue
#78.

### Web and native UI stay separate

`apps/web` and `apps/expo` each own their presentation code; they share domain logic only
through `packages/contract` — zod schemas and pure domain rules. The goal is better native
quality without sharing presentation code; a DOM/native component layer is not.

- **Sign-up upgrades the anonymous user in place.** When a session exists, `auth.signUp` sets
  email and password on the current user rather than minting one, so pre-sign-up letters
  and likes stay theirs.
- **External legal pages are acceptable.** Native About, Privacy and Terms open the website.
- **Preserve the avatar mapping.** `getLegacyAvatarIndex` (`packages/contract/src/user/user-display.ts`)
  hashes the display name modulo `LEGACY_AVATAR_COUNT`. Changing the hash or the modulus —
  adding an avatar counts — reshuffles every existing user's avatar.

**Out of scope:** shared React components across DOM and native; a visual rewrite
disconnected from the current brand; a database schema rewrite.

### Stored emails keep their casing; lookup is exact first

`findUserByEmail` (`packages/service/src/auth/email-identity.ts`) backs sign-in and password
reset: exact match first, then `lower(email)` only when that names ONE account. Accounts that
differ only in case exist, and only an exact match reaches either.

**Nothing rewrites a stored address's case** — no backfill, no lowercase on write
(`emailAddress` in `packages/contract/src/auth/auth-schema.ts` only trims). Every earlier deploy looks
up by exact match, so the moment a stored casing changes, a rollback locks its owner out of
the casing they have always used. Lowercasing stored rows and a unique index on
`lower(email)` wait until the exact-first lookup is past any rollback horizon and a person
has merged the case-twins. Until then `isEmailTaken` refuses new case-duplicates and
`User_email_lower_idx` stays non-unique.

## Tracked constraints — do not "fix" these

- **TypeScript is split across two catalogs.** The default catalog is on v7; Expo sits on
  `catalog:expo` (`~6.0.3`), the version Expo SDK 57 blesses. Next 16.3 shells out to the
  local `tsc` CLI, so `next build` still type-checks on TS 7.
- **Update sweeps are only half-guarded.** `update.ignoreDeps` in `pnpm-workspace.yaml`
  makes `pnpm up --latest -r` skip the Expo-only names (`expo`, `expo-*`, `@expo/*`,
  `react-native`, `react-native-*`, `@react-native/*`, async-storage, lottie, nativewind).
  It matches by name, so `react`/`react-dom`/`@types/react`/`typescript` cannot be listed
  without freezing web: a sweep WILL bump their `expo:` catalog rows. Revert those rows by
  hand, then run `npx expo install --check` in `apps/expo`. The `Expo SDK versions`
  workflow runs that check on PRs touching mobile dependencies and weekly (not on every PR:
  it goes red whenever Expo ships a patch), and `apps/expo/src/release-pins.test.ts` fails
  if Expo resolves a TypeScript other than 6.
- **NativeWind is on `5.0.0-preview.3`** (exact pin) with `react-native-css@3.0.7`. Do not
  bump either without bumping both and running a real device build. Exit criterion:
  NativeWind 5.0.0 stable.
- **`lightningcss` is pinned** via `overrides` in `pnpm-workspace.yaml` (pnpm 12 reads
  overrides there, not from `package.json`). **`react-native-svg` is an exact pin** in
  `apps/expo/package.json` — the Expo SDK 57-blessed patch; move it with the Expo SDK.
- **`apps/expo/eas.json` `build.base.pnpm` must match the root `packageManager`.** EAS does
  not read `packageManager`, and `corepack: true` without the pin installs the image's default
  pnpm and dies on the Corepack shim (verified on a real build). Bump both together;
  `apps/expo/src/release-pins.test.ts` fails when they drift.
- **Every env var `next build` reads must be in `build.env` in `turbo.json`.** Turbo's
  strict env mode strips undeclared system variables, and Vercel supplies env as system
  variables; `.env` (loaded inside the task by `dotenv`) hides the gap locally. A missing
  `COOKIE_SECRET` or `POSTGRES_URL` fails the Vercel build; a missing optional var builds
  silently without it, outside the cache key. The build loads `packages/service` at module level:
  `COOKIE_SECRET`, `COOKIE_SECRET_LEGACY` (`auth/session.ts`), `POSTGRES_URL`
  (`db/src/drizzle-client.ts`), `RESEND_API_KEY`, `RESET_LINK_ORIGIN` (`env.ts`). Do not move them
  back to `globalEnv`: there they bust every typecheck and test cache.
- **Expo's `react`/`react-dom`/`typescript` are pinned via the `expo` named catalog**, not
  the default one. Expo must hold SDK-blessed versions, which may diverge from web. Re-run
  `npx expo install --check` in `apps/expo` after touching any mobile dependency.
- **The RPC wire can change freely until the Expo app is in the stores.** Until then, every
  client ships with the server: the web app, and the legacy Capacitor app that loads it live.
  A store build keeps the `@orpc/client` it was built with. After release, an oRPC bump that
  changes the wire (as beta.34 did, by dropping `inferable` from error bodies) must keep
  answering old builds. From that bump on, clients send a version header, and the server serves
  the old shape to any call without one.
