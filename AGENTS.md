# AGENTS.md

**Yours Sincerely** is an anonymous love-letter app — letters written in disappearing ink. One typed stack (oRPC · Drizzle · Postgres) behind a Next.js web app (`apps/web`) and an Expo native app (`apps/expo`). This is the one instruction file for every coding agent, meant to be **run**, not just read. Claude Code, Codex and the rest all load `AGENTS.md`, here and in the workspace directories that carry their own. Don't add a `CLAUDE.md`: Claude Code then reads that file instead of this one.

## How we work

The same text in every kyh repo: change it in `kyh/init` first, then copy it out. A stricter rule
elsewhere in this repo wins.

- **Test what you changed, once, as you go.** Run the full `pnpm verify` once, before you push, not
  before each commit. Re-run a passing check only when a later change could affect it. Don't
  benchmark or compare old and new unless asked.
- **Go deeper where a mistake is costly**: a schema change or migration, auth, payments, a release,
  or a bug that is hard to reproduce. Check those as much as they need.
- **Do what was asked.** List other problems you notice at the end, and leave them alone.
- **When a request is unclear, pick a sensible default, say which, and keep going.** Ask first only
  when a wrong guess would be hard to undo.
- **Visual work gets a fresh reviewer.** Before you call it done, have a subagent that hasn't seen
  the work critique screenshots of it. Fix what it finds, in two rounds at most.

## Quickstart (headless)

```sh
pnpm install && pnpm bootstrap --yes
pnpm dev:web           # → http://localhost:3000
```

`pnpm bootstrap` (`scripts/bootstrap.ts`) is the whole provisioning story, and it is safe to re-run: it never prompts (`--yes` is accepted and changes nothing), and each step skips or no-ops what is already done. It writes `.env` if there is none (a copy of `.env.example` with a fresh `COOKIE_SECRET`), then runs `pnpm db:start`, `pnpm db:push` and `pnpm db:seed`. It never touches production: no `db:push-remote`, no `.env.production*`.

`pnpm db:push` is not optional when you provision by hand. The schema is declared, not migrated, so a fresh clone or a new branch that skips it gets a database with no tables and a 500 on first page load.

Liveness: `curl -s localhost:3000/api/health` → `{"status":"ok"}`. It answers without touching the database; the home page is the check that also needs data.

### Local Supabase

`pnpm db:start` runs the Supabase CLI's native runtime: Postgres as a plain process, on macOS 14+ (Apple silicon) and Linux (glibc 2.35+). The local stack is Postgres alone — `packages/db/supabase/config.toml` turns off every service the app does not use, the Data API included. The CLI keeps one stack per checkout AND git branch, each with its own data and its own port, so `db:start` then has the CLI write this branch's URL into `.env.database` (`supabase status --env`, `DB_URL` renamed to `POSTGRES_URL`). The `with-env` scripts load `.env.database` before `.env`, so it wins; delete it to use `.env`'s instead.

The same start appends `TEST_POSTGRES_URL`: a second database, `test`, on that Postgres, which only the test suites use. `pnpm db:push` creates it when missing and pushes the schema to both, so after a bootstrap a plain `pnpm test` runs the database suites and the dev database keeps its rows.

- **A new branch or worktree starts with an empty database**: `pnpm bootstrap --yes` there. The previous branch keeps its own, and `pnpm db:start` after switching back points `.env.database` at it. Worktrees and parallel agents never share a database or a port. Never pin a port in `config.toml`: a second branch's stack then fails to bind.
- The first start downloads Postgres (~400 MB from GitHub releases, cached in `~/.supabase/cache`); after that a start takes seconds. `pnpm db:stop` keeps the data and `.env.database`, so with the stack stopped the database suites fail to connect rather than skip. `pnpm db:reset` wipes the dev database, then re-pushes and re-seeds. After editing `config.toml`, `pnpm db:stop && pnpm db:start` applies it.
- Postgres refuses to run as root, which is how cloud sessions run. The cloud environment names an unprivileged user in `SUPABASE_NATIVE_POSTGRES_USER` (Cloud sessions, below); anywhere else that runs as root, do the same (the CLI's error says how).
- `pnpm -F db supabase stack list` lists every stack on the machine; `pnpm -F db supabase stack stop --all` stops them all.

## Cloud sessions

The same text in every kyh repo: change it in `kyh/init` first, then copy it out.

Start cloud sessions, on this repo alone or in a project thread, on the "kyh" cloud environment; any
other sets nothing up. Its setup script installs dependencies, writes `.env` from each `.env.example`
with fresh secrets, adds the user Postgres runs as (sessions are root) and links the Vercel Blob
stores without a real key. It starts no process: carry on from the quickstart. Whatever else a cloud
session needs goes there, not in a `SessionStart` hook, which project threads never run.

An app with a Vercel Blob store names it in its `.env.example`: `BLOB_STORE_ID` and, commented out,
`VERCEL_PROJECT_ID`, `VERCEL_ORG_ID` and `VERCEL_GIT_REPO_SLUG` (this repo's name). They are ids, not
secrets. The setup script links every app that has all four, so a new store needs those lines and no
change to the environment. Cloud sessions then read and write the live store. The script skips ids
that name another repo, so a new repo made from `kyh/init` never writes to init's store: replace all
four values, or delete the lines. Never add them where this guide's own rules forbid it.

## Fresh clone & remote sessions

Everything is committed except `node_modules`, `.env` and `.env.database`, including the `practices-*` skills (`.agents/skills/`, linked from `.claude/skills/`). Personal tooling (workflow skills, a browser agent) installs at user level, not here: the `practices-development` skill lists what's recommended. `.codex/environments/environment.toml` describes the cloud runner (it runs `pnpm i` on clone and exposes a `dev:web` action); it is autogenerated, do not hand-edit it. In remote sessions `pnpm db:start` runs as it does on a laptop, so they can push the schema, run the database suites and drive the app. `pnpm verify` needs no database, only `COOKIE_SECRET` and `POSTGRES_URL` set; without `TEST_POSTGRES_URL` the database suites report skipped.

`COOKIE_SECRET` signs the session cookie, and the session cookie **is** the user id. Under `NODE_ENV=development` or `test` an empty value falls back to a public dev constant, so `pnpm dev:web` works without one. Every other environment fails to boot without it (`packages/service/src/auth/session-core.ts`), and that includes `next build`, which runs as production: `pnpm build` and `pnpm verify` fail on an empty secret. Bootstrap generates one; `.env.example` carries a local-only dummy for a hand copy, which only `development` and `test` accept: `pnpm build` refuses it like an empty one. Anywhere real, generate one with `openssl rand -base64 32` (32-character minimum).

`POSTGRES_URL` fails closed the same way. Only tests fall back, to a URL nothing listens on; anything else without it throws `Missing POSTGRES_URL`, development included, because local Supabase has no fixed port to guess. Any URL passes the build — postgres.js connects lazily, and CI's build uses an unreachable one.

Every other key in `.env.example` may stay empty: a missing one disables its feature rather than crashing boot. `packages/service/AGENTS.md` says what each does when empty (reset and report mail, `REPORT_EMAIL_TO`, `RESET_LINK_ORIGIN`).

## Login

**There is no seeded login.** `pnpm db:seed` runs `scripts/seed.ts`, a _performance_ fixture — 200 users, ~8k letters, 40k likes, shaped to make `EXPLAIN` honest. It sets no password hash, so none of those accounts can sign in. It runs once per database: a second run sees the fixture and skips. Reach for it when profiling, not when you need an account.

You usually do not need one. Identity here is **anonymous-first**: writing a letter requires no account — the server mints a credential-less user on first write. Only Settings, Profile and the blocked-writers list need a real account: sign up at `/auth/sign-up` with any email and password (`[data-test="email-input"]`, `[data-test="password-input"]`, "Sign Up"). No mail is sent, and `pnpm e2e account` drives exactly that.

The session comes back as a signed `Set-Cookie` and the browser keeps it. `/auth/sign-in` takes an optional `?next=<same-origin path>` to land somewhere other than `/`.

The HTTP API is oRPC at `/api/orpc/<router>/<procedure>` (e.g. `auth/signInWithPassword`), POST-only — a GET gets a 405 — and the body is the RPC envelope `{"json":{…}}`, not a bare payload. An `Origin` header naming anything but the server's own origin gets a 403; `curl` and React Native send none, so neither is affected. There is no REST `/api/auth/*` endpoint, and a `curl` carries no session cookie, so anything behind a login answers `UNAUTHORIZED`. Drive the UI instead.

## Verify a change end-to-end

Static gate — run before every push. It is what the `ci` job in `.github/workflows/ci.yml` runs, in the same order, plus `git diff --exit-code` right after typecheck (typecheck runs `expo customize` and `next typegen`, which must not rewrite tracked files) and, before the tests, a schema push to CI's Postgres with a check that a second push would change nothing.

```sh
pnpm verify   # typecheck · lint · format · knip · test · build
```

Smoke gate (the `smoke` CI job) — drives a **running** server: health, the security headers, an anonymous letter that must mint a session and come back through the feed, sign-up, a protected procedure, and the cross-origin refusal. It fails naming the step that broke, and deletes the account it made.

```sh
pnpm dev:web &        # or a production build: pnpm -F @repo/web build && pnpm -F @repo/web start
pnpm smoke            # PORT or SMOKE_URL picks the server; it writes, so never aim it at production
```

Evidence — drive the **real** web UI in Chromium and keep what it showed. Not a CI gate:

```sh
pnpm e2e --list         # the feature map: each flow, its route and the files behind it
pnpm e2e write-letter   # or several names, or --all; local app and local POSTGRES_URL only
```

Each flow starts as a guest or a freshly signed-up member, writes what it needs through the API, runs, writes `.evidence/<flow>/` (`before.png`, `after.png`, `a11y.txt`, `result.json` with the words it saw and any console errors) and deletes the users it made. Touched a feature? Run its flow, look at `after.png` and cite the evidence in the PR; no flow covers it? Add one to `scripts/e2e/flows.ts`. It needs a Chromium: run `pnpm exec playwright install chromium` once, or set `E2E_CHROMIUM` to one you have. Poke around by hand with whatever browser agent you have installed, then turn what you checked into a flow. What each check proves, and which a PR needs, is in the `practices-development` skill.

At the 1280px desktop width the inline compose box (`#post-input`) is on screen. Below the `md` breakpoint (or with the feed in its stack layout) it is hidden and composing opens from the floating "New Post" button. The hidden box stays in the DOM, so `#post-input` and a "Publish" button then match it first: scope to the dialog, as the `write-letter-phone` flow does.

Don't stop at typecheck and tests. Exercise the flow and look at the result.

## Platform matrix

| Surface                  | Dev command           | Agent-verifiable at runtime?            |
| ------------------------ | --------------------- | --------------------------------------- |
| Web (Next.js)            | `pnpm dev:web`        | **Yes** — `pnpm e2e`, `pnpm smoke`      |
| Native (Expo)            | `pnpm dev:expo`       | **Android** — `pnpm e2e mobile-sign-in` |
| Legacy shell (Capacitor) | `pnpm dev:mobile-ios` | No — and it has no JS of its own        |

`apps/mobile` is `android/`, `ios/` and a Capacitor config; it has no `src/`, no typecheck and no tests, so `pnpm verify` structurally cannot cover it. It is **not** dead code — see "Architecture decisions" below. For Expo, see `apps/expo/AGENTS.md`.

## Surface parity

The same text in every kyh repo with more than one way in, up to the list of surfaces: change it in
`kyh/init` first, then copy it out.

- **A capability ships on every surface in the same change.** A surface is a way in to the product:
  an app, a command, a tool, an API, a published package. Adding, renaming or removing something, go
  through the list below and say in the PR what changed on each.
- **Define it once, in the contract**: input, output, permission, errors. A command and a tool for
  the same thing share its name and field names.
- **The words move too**: docs, skills, tool descriptions, `--help`, `/llms.txt`.
- **A gap needs its reason, in the surface's parity test.** The test fails on a capability the
  surface lacks, or has alone, without one. Fix a gap your change caused; report any other.

The surfaces here, each held to `@repo/contract` by its parity test (`git ls-files '*parity.test.ts'`):

- **Web and native** (`apps/web`, `apps/expo`): the same features on the same procedures, each with its
  own UI.
- **Web alone**: admin. **Native alone**: push notifications.
- **`apps/mobile`** loads the live site and gets no features of its own.

The tests read each app's source for the procedures it calls. They don't see form fields or
device-only features such as sharing: check those by hand.

## Rules that matter

- **Follow the upstream guide, and record it.** A convention here follows a tool's own documented practice. The `practices-*` skills (`.agents/skills/`, one per area: development, tooling, drizzle, orpc, nextjs, ui, testing, expo) say how this repo does each thing and link the public page it follows; they load when you work in that area. Read the linked page before building, since the link is the source of truth. Adding or changing a convention means adding or changing its row in the same commit. No row without a link.
- **Every mutation calls an invalidation policy.** There is no global `MutationCache` and no default `mutations.onSuccess` — TanStack merges mutation options by spread, so a default would be silently replaced by any per-mutation handler. Policies are named by event (`afterPostCreated`, `afterBlocksChanged`, …) in `#/lib/query-policies.ts`, with the same names in web and expo: a mutation's success handler calls exactly one `after*` policy and never composes refreshes itself. A new mutation event gets a new policy there, on both platforms. Mutations go through oRPC, never a Next Server Action (lint-enforced; the one exception, the web feed-layout cookie, says why beside its disable).
- **Shared domain logic lives in `packages/contract`**, used by both web and expo — not duplicated per platform.
- **No `any`, no non-null `!`, no `as`.** Lint bans type assertions outright (`as const` and `satisfies` remain). Kebab-case filenames. Make illegal states unrepresentable.
- **State machines are explicit.** Flags that move together (`isSigningOut` + `isPreparingDelete`, `submitted` + `errors`, `closing` + `previousOpen`) become one discriminated union. In React, `useReducer` with named events when transitions have guards or carry data; one union `useState` when a handler just sets a label. The reducer is pure, in a `.ts` beside its hook, and tested there (`apps/expo/src/components/ui/presence.ts`, `notifications/push-session.ts`, `auth/validated-form.ts`). Derive what can be derived (field errors from values, the push banner from the session) rather than storing it.
- **Lint is a clean gate.** `oxlint.config.ts` extends the ultracite presets (core, react, anti-slop, landmines; next for `apps/web` and `packages/service`), every rule is an error, repo-specific rules live in `scripts/lint/yours-sincerely-plugin.ts` (a recurring review finding becomes a rule there, not a sentence here), and no preset rule is turned off except the one the assertion ban makes redundant. Lint is type-aware, so a file no tsconfig includes lints with `error` types: every TypeScript file belongs to one (the root `tsconfig.json` covers `scripts/`; dot folders such as `.well-known` need an explicit include). Fix the code, not the config; a `// oxlint-disable-next-line rule -- why` needs its reason, and an unused one fails. Landmines bans prose comments (allowed: lint and TypeScript directives, a single-line `// WARNING:` for a dangerous footgun that has already bitten, TSDoc on exported API), so the reasoning goes in the commit, the PR or these docs. It also bans annotated return types on functions with a body: pin a contract with `satisfies` or a typed variable (`const f: (x: X) => Href = (x) => …`). Awaits that must run in order go through `inSequence` (`@repo/contract/in-sequence`) or a recursive call, never an `await` inside a loop. Package `exports` are explicit, no `./*` wildcard.
- **Env is read only in `env.ts` files** (lint-enforced), one per runtime; each turns a blank value into unset. The cookie secrets are the exception, passed on untouched by `packages/service/src/auth/env.ts`: never trim them. The `practices-tooling` skill has the row.
- **Package walls are lint-enforced.** Only `packages/service` talks to Postgres: `@repo/db` is off limits in `apps/web`, `apps/expo`, `packages/contract` and `packages/ui`. `apps/expo` may not import `@repo/service` at all; wire types come from `@repo/contract`.
- **The schema is declared, not migrated.** `pnpm db:push` is the whole deploy: `drizzle-kit push`, then every file in `packages/db/sql/`. `pnpm db:push-remote` writes **production** — never run it to check something, and agents are denied it. Push silently ignores a changed view body and an index redefined under its old name: read `packages/db/AGENTS.md` before touching the schema.
- **Tests use real implementations.** Node's runner, `*.test.ts` beside the subject, no module mocks, stubbed globals, fixed sleeps or retries. A test that touches the database is gated with `{ skip: dbSuiteSkip }` and runs against the pushed `test` database (`packages/service/AGENTS.md`); anything else with I/O gets a dependency-injected `*-core.ts` tested with in-memory fakes. Test globs in package.json scripts stay single-quoted (`'src/**/*.test.ts'`) so `/bin/sh` cannot expand them and silently narrow the run.
- **Scripts live in the root `scripts/`.** One stays in its workspace only when it is a step of that workspace's own command, or runs on its code and packages.
- **Node runs the TypeScript.** Every script and test runs on plain `node` (`node file.ts`, `node --test`): no tsx, no loader, no build step. Type stripping resolves nothing for you, so an import names the file: relative and `#/` imports carry `.ts`/`.tsx` (`import/extensions` and `tsrs` enforce it in every workspace but `apps/expo`, whose Metro platform suffixes need extensionless relative imports), and syntax must be erasable (no enums, no parameter properties). A value import from a package with no `exports` map needs its file path where Node loads it: `next/headers.js` and `next/server.js` (`packages/service`, the oRPC route test); a type-only import is erased and keeps `next/server`.
- **`#/` subpath imports, never tsconfig `paths`.** An alias is `"#/*": "./src/*"` in the workspace's `package.json` `imports` (`apps/web`, `apps/expo`, `packages/ui`); code imports `#/lib/foo.ts`, `#/components/x.tsx`. Node, TypeScript, Turbopack, Metro, knip and the shadcn CLI all read that one map. Code in another workspace goes through that package's `exports` (`@repo/ui/components/button`). `#/` needs Node 24.14 / 25.4+ and TypeScript 6.0+ ([Node: subpath imports](https://nodejs.org/api/packages.html#subpath-imports), [shadcn: package imports](https://ui.shadcn.com/docs/package-imports)).
- **JSX stays out of Node-run paths.** Node runs no `.tsx`. A test imports only `.ts` modules, so logic a component needs lives in a `.ts` beside it (`apps/web/src/orpc/browser.ts` holds the RPC link and `orpc` utils; `react.tsx` only the provider). Nothing renders a component under test, so there is no vitest; add it, beside `node:test`, only for a test that must.
- **knip is a gate.** `pnpm knip` fails on an unused file, export or dependency, entry-file exports included; `knip.json` names only what knip cannot see. Un-export or delete rather than add to it.
- **New releases wait a day.** pnpm refuses a version published under 24 hours ago (`minimumReleaseAge`). To take one sooner, list its exact version under `minimumReleaseAgeExclude`; the entry prunes itself.
- **Read "Architecture decisions — do not reverse" below before touching sessions, RLS/the Supabase Data API, or `apps/mobile`.** Each one has a silent, severe failure mode.

## Architecture decisions — do not reverse

These look like anti-patterns from the outside. They are deliberate, and each one has a failure mode that is silent and severe.

### Sessions are hand-rolled and never expire

Sessions are a signed cookie, not Supabase Auth: Supabase is the Postgres host and local CLI only. **Do not add a timeout, an idle expiry, or a shorter max age**, and keep the cookie payload backward-compatible with cookies already in the wild, or it is a mass logout. Revocation (`sessionEpoch`) exists and is a different thing. `packages/service/AGENTS.md` has the reasons and the rules; read it before changing anything under `packages/service/src/auth`.

### The Supabase Data API is OFF — that is why there are no RLS policies

There is not a single RLS policy in this repo, and that is correct: nothing can reach the tables except `packages/service`, which holds the Postgres connection directly.

**If anyone re-enables the Data API (PostgREST), every table in `public` becomes directly readable and writable with the anon key, bypassing all of `packages/service`** — every authorization check and input cap in the oRPC layer becomes optional. Turning it on without first writing RLS policies for every table is a full data breach, not a config change.

### Legacy Capacitor runtime in `apps/web` is load-bearing

`apps/web` still depends on `@capacitor/app`, `@capacitor/core`, `@capacitor/splash-screen` and mounts `apps/web/src/components/providers/capacitor-bridge.tsx` in the root layout. **Do not remove them.** The legacy Capacitor app is a _remote WebView_ pointed at production web — it runs `apps/web`'s JavaScript live on users' phones today. The bridge hides its splash screen (`launchAutoHide: false` makes `SplashScreen.hide()` mandatory) and wires the Android back button. Removing it strands every remaining legacy install on a permanent splash screen. Gated on store-rollout data; tracked as GitHub issue #72. Do not add features to the legacy shell either.

`apps/expo/src/lib/legacy-session-migration*.ts` is the identity-upgrade path off that app. It must survive.

### `apps/mobile` cannot be deleted yet either — the Android id still matches

It is tempting to delete `apps/mobile` on the grounds that its `appId` (`com.kyh.yourssincerely`) does not match the live iOS bundle (`com.tehkaiyu.yourssincerely`). That reasoning is **only true for iOS**.

On Android it is the opposite: `apps/mobile/android/app/build.gradle` declares `applicationId "com.kyh.yourssincerely"`, which is **exactly** `MOBILE_ANDROID_PACKAGE` in `packages/contract/src/site/mobile-identity.ts` — the live Play Store package. So `apps/mobile` is the only source in the repo that can rebuild the shipped legacy **Android** app, and the release gate (GitHub issue #125) still has its store-delivered Capacitor → Expo identity check open on physical phones (the emulator journey passed; the Play-delivered phone upgrade is pending). Delete it only once that gate is closed (or once it is agreed the store build alone is enough — `docs/phone-testing.md` says the upgrade test installs the public store build, which would make deletion safe). Tracked as GitHub issue #78.

### Web and native UI stay separate

`apps/web` and `apps/expo` each own their presentation code; they share domain logic only through `packages/contract` — zod schemas and pure domain rules. The goal is better native quality without sharing presentation code; a DOM/native component layer is not.

- **External legal pages are acceptable.** Native About, Privacy and Terms open the website.
- **Preserve the avatar mapping.** `getLegacyAvatarIndex` (`packages/contract/src/user/user-display.ts`) hashes the display name modulo `LEGACY_AVATAR_COUNT`. Changing the hash or the modulus — adding an avatar counts — reshuffles every existing user's avatar.

**Out of scope:** shared React components across DOM and native; a visual rewrite disconnected from the current brand; a database schema rewrite.

## Tracked constraints — do not "fix" these

- **TypeScript is split across two catalogs.** The default catalog is on v7; Expo sits on `catalog:expo` (`~6.0.3`), the version Expo SDK 58 blesses. Next shells out to the local `tsc` CLI, so `next build` still type-checks on TS 7. The other Expo pins are in `apps/expo/AGENTS.md`.
- **`lightningcss` is pinned** via `overrides` in `pnpm-workspace.yaml` (pnpm 12 reads overrides there, not from `package.json`).
- **Every env var `next build` reads must be in `build.env` in `turbo.json`.** Turbo's strict env mode strips undeclared system variables, and Vercel supplies env as system variables; `.env` (loaded inside the task by `dotenv`) hides the gap locally. A missing `COOKIE_SECRET` or `POSTGRES_URL` fails the Vercel build; a missing optional var builds silently without it, outside the cache key. The build loads `packages/service` at module level: `COOKIE_SECRET`, `COOKIE_SECRET_LEGACY` (`auth/env.ts`), `POSTGRES_URL` (`db/src/env.ts`), `AI_GATEWAY_API_KEY`, `EXPO_ACCESS_TOKEN`, `REPORT_EMAIL_TO`, `RESEND_API_KEY`, `RESET_LINK_ORIGIN` (`env.ts`). Do not move them back to `globalEnv`: there they bust every typecheck and test cache.
- **The RPC wire can change freely until the Expo app is in the stores.** Until then, every client ships with the server: the web app, and the legacy Capacitor app that loads it live. A store build keeps the `@orpc/client` it was built with. After release, an oRPC bump that changes the wire (as beta.34 did, by dropping `inferable` from error bodies) must keep answering old builds. From that bump on, clients send a version header, and the server serves the old shape to any call without one.

## Stack and structure

pnpm + Turborepo · Next.js (App Router, Turbopack), Tailwind v4, shadcn · Expo / React Native · oRPC (contract-first) · Drizzle ORM on Postgres (Supabase as the host) · hand-rolled signed-cookie sessions · in-house notifications (the `Notification` table) plus Expo push, no third-party service · Vercel.

```
apps/
  web/         # Next.js web app
  expo/        # iOS/Android native app (Expo) — the one that ships; has its own AGENTS.md
  mobile/      # Legacy Capacitor shell — superseded, pending removal (see above)
packages/
  contract/    # SHARED domain: the oRPC contract, zod schemas and pure rules used by BOTH clients
  db/          # Drizzle schema, sql/, Postgres client, local Supabase config — has its own AGENTS.md
  service/     # oRPC implementation of the contract + sessions, push, notifications — has its own AGENTS.md
  ui/          # shadcn-ui components (web only)
.agents/skills/ # practices-* skills: which upstream practice each convention follows, with the link
```

**Contract-first API.** `@repo/contract` is the single source of truth for the wire: each router has `src/<router>/<router>-contract.ts`, built on the procedure kinds in `base.ts` — `publicBase` / `protectedBase`, plus `mintingBase` (a public write that mints an anonymous user), `signInBase` and `signOutBase` (answer with a new or cleared session cookie). All are plain `oc`: they name the kind of procedure and declare no errors; the session kinds add a meta that clients read through `SESSION_PROCEDURE_PATHS` (`client/session-procedures.ts`) to serialize cookie-changing calls, so a new one only needs the right base, and `src/index.ts` assembles them into `contract`. A new procedure starts in its contract. Its zod inputs, with the constants and rules that travel with them, live beside it in `src/<router>/<router>-schema.ts`, exported as `@repo/contract/<router>/<router>-schema` so a form validates with the schema the server does. Pure rules both clients share, not wire, sit in the folder of the domain they belong to (`post/post-content.ts`, `post/post-menu.ts`, `user/user-calendar.ts`, `like/like-cache.ts`, …); rules with no router go in `site/` or `client/`. Only `index.ts`, `base.ts`, `server-date.ts` and `in-sequence.ts` stay at the root, and each module is its own subpath export. Outputs are `type<T>()` over wire interfaces written in the contract: compile-time only, no runtime validation, and never a `@repo/db` type, because Expo compiles the contract. Clients type against `ContractClient` / `RouterOutputs` (plus `FeedPost`, `FeedFilters`) from `@repo/contract`; only the web route handler and RSC caller import `@repo/service`. How the service implements it is in `packages/service/AGENTS.md`.

## Commands

```bash
pnpm bootstrap --yes  # Provision: .env with a fresh COOKIE_SECRET, db:start, db:push, db:seed; re-runnable
pnpm dev              # All packages (turbo run)
pnpm dev:web          # Web only (dev:expo likewise)
pnpm verify           # typecheck · lint · format · knip · test · build (static CI gate)
pnpm smoke            # Drive a running app end-to-end (runtime CI gate)
pnpm e2e <flow>     # Drive a feature on the site or the Android app; evidence in .evidence/ (--list, --all)
pnpm e2e:android    # Boot an Android emulator for the mobile flows (installs the SDK parts it lacks)
pnpm typecheck        # tsrs per workspace, after next typegen and expo customize
pnpm lint             # oxlint via the ultracite presets (lint:fix to autofix)
pnpm lint --type-check # the same plus type errors: the quick check while editing; run typecheck once on a fresh clone first
pnpm format           # oxfmt --check (format:fix to write)
pnpm knip             # Unused files, exports and dependencies
pnpm test             # node:test; database suites run on TEST_POSTGRES_URL (.env.database, from
                      # pnpm db:start) and skip without it; in CI they fail instead
pnpm build            # Build all

pnpm db:start         # Local Supabase, native; writes POSTGRES_URL and TEST_POSTGRES_URL into .env.database
pnpm db:stop          # Stop Supabase; keeps the data and .env.database
pnpm db:push          # Push the schema (drizzle-kit push + sql/) to the local dev and test databases
pnpm db:reset         # Reset the dev database, push and re-seed
pnpm db:seed          # Perf fixture — large, skips if already seeded, no signable accounts
pnpm db:push-remote   # Push schema to PRODUCTION: prints the plan, waits for a typed yes
pnpm -F @repo/db push:check   # Fail unless a second push would change nothing
pnpm og:video         # Re-render public/og/og.mp4 and its poster (needs Playwright's Chromium,
                      # pnpm -F @repo/web exec playwright install chromium, and ffmpeg; not in verify)
```

## Map

- `apps/web` (Next.js) · `apps/expo` (React Native) · `apps/mobile` (legacy Capacitor) · `packages/{contract,service,db,ui}`
- `.agents/skills/practices-*` — the upstream practice behind each convention, with its link
- `apps/expo/AGENTS.md`, `packages/db/AGENTS.md`, `packages/service/AGENTS.md` — what only matters inside that workspace
- `packages/service/src/auth/session.ts` + `session-core.ts` — the hand-rolled auth · `packages/service/src/env.ts` — server env · `scripts/e2e/flows.ts` — the end-to-end flows · `packages/db/src/drizzle-schema.ts` — the tables · `packages/db/sql/README.md` — the SQL half of the schema
- `README.md` — human-facing setup · `docs/` — phone testing, release inputs, the legacy-to-Expo upgrade verification
