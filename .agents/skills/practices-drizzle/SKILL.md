---
name: practices-drizzle
description: How this repo does Drizzle and Postgres and the public docs each convention follows (the schema flow, the sql/ half, connections and local Supabase). Use before changing the database schema, a file in packages/db/sql, the drizzle config, connection options, the push scripts or the Supabase config, so the change follows the current upstream guide.
---

# Drizzle practices

How this repo does it, and the public guide each choice follows. Each row is a convention, where it lives, and the upstream page that documents it.

- **Read the linked page before you build.** The link is the source of truth, not the row. If upstream has moved on, follow upstream and update the row.
- **Change the row with the code.** Adopting, dropping or changing a convention changes its row in the same commit.
- **No row without a link.** Where upstream is silent, the row says what the choice rests on instead.

`packages/db/AGENTS.md` holds what the docs do not: push's blind spots for views and indexes, and how to order a schema change against a deploy.

## Schema flow

| Practice                                                                                                                                                                                                                                                                                  | Where                                                                | Upstream                                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **Migrations option 2: codebase first, push.** The TypeScript schema is the source of truth and `drizzle-kit push` applies it. No migration files exist.                                                                                                                                  | `packages/db/src/drizzle-schema.ts`, `pnpm db:push`                  | [Migrations](https://orm.drizzle.team/docs/migrations)             |
| A view is declared `.existing()`, for its column types only: drizzle-kit ignores such a view, and its DDL lives in `sql/090-views.sql`, re-applied on every push.                                                                                                                         | `packages/db/src/drizzle-schema.ts`, `packages/db/sql/090-views.sql` | [Views](https://orm.drizzle.team/docs/views)                       |
| A local push is forced (`--force` auto-accepts data-loss statements), so it never waits on a prompt. A production push prints its plan first (`push --explain`, a dry run) and applies only after a typed `yes`.                                                                          | `packages/db` `push:apply`, `push:remote`                            | [drizzle-kit push](https://orm.drizzle.team/docs/drizzle-kit-push) |
| CI pushes to an empty database, then proves a second push would change nothing (`push --explain --output json` must answer `no_changes`). Push has no history to diff, so idempotence is the check. The page documents `--explain`; `--output json` is only in `drizzle-kit push --help`. | `packages/db/src/check-push.ts`, `.github/workflows/ci.yml`          | [drizzle-kit push](https://orm.drizzle.team/docs/drizzle-kit-push) |

## Connections

| Practice                                                                                                                                                                                                                                                                             | Where                                                                | Upstream                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| The runtime client is postgres.js with `prepare: false`: production sits behind Supabase's transaction-mode pooler, which supports no prepared statements. The pool is capped (`max`, `idle_timeout`).                                                                               | `packages/db/src/drizzle-client.ts`                                  | [Drizzle with Supabase](https://orm.drizzle.team/docs/connect-supabase)                                |
| DDL never goes through the transaction pooler: a `:6543` URL is rewritten to the same host's session mode (`:5432`) for both halves of a push. Supabase documents session mode as the alternative on an IPv4-only network; its first choice for migrations is the direct connection. | `packages/db/src/connection-url.ts`                                  | [Supabase: connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres) |
| drizzle-kit connects with a 5s `lock_timeout`, passed as a libpq `options` parameter, so a push fails fast instead of queueing behind a lock. Drizzle's docs are silent on session parameters; this rests on Postgres.                                                               | `packages/db/drizzle.config.ts`, `packages/db/src/connection-url.ts` | [libpq: options](https://www.postgresql.org/docs/current/libpq-connect.html#LIBPQ-CONNECT-OPTIONS)     |

## Local Supabase

| Practice                                                                                                                                                                                                                  | Where                              | Upstream                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------ |
| The local stack is Postgres alone, on the CLI's stack backend: one stack per checkout and git branch, each on its own port. `project_id` only labels it and names no hosted project; `major_version` equals production's. | `packages/db/supabase/config.toml` | [Supabase CLI config](https://supabase.com/docs/guides/local-development/cli/config) |
