# packages/db

Drizzle schema, the `sql/` half of the schema, the Postgres client and the local Supabase config. Root `AGENTS.md` holds everything shared (including how local Supabase runs); this file is what only matters here. The `practices-drizzle` skill links the upstream page behind each convention.

```bash
pnpm -F db studio     # Drizzle Studio
pnpm -F db seed       # Run seed script
pnpm -F db apply-sql  # Re-apply sql/ only (push already does this)
pnpm -F db push:test  # Create the test database if missing and push both halves to it
pnpm -F db push:check # Fail unless a second push would change nothing
```

## The schema is declared, not migrated

There are no migrations and no `supabase/migrations` directory. The schema has two halves, and `pnpm db:push` applies both, in this order, to the dev database and then to the `test` database:

1. `src/drizzle-schema.ts` — tables, columns, indexes. `drizzle-kit push` syncs these, except an index redefined under its old name (below).
2. `sql/*.sql` — functions, triggers, grants, **and views**. `src/apply-sql.ts` runs every file, in filename order, in one transaction (so none may use `CREATE INDEX CONCURRENTLY`). Every file is idempotent; it re-runs on every push. See `sql/README.md`.

`pnpm db:push` is therefore the whole deploy, and `pnpm db:reset` is `supabase db reset && push && seed`. Nothing is replayed, so no migration history can drift from the schema. CI pushes to an empty Postgres and then runs `push:check`, which fails unless a second push plans nothing.

The local push runs `drizzle-kit push --force` so a headless run cannot hang on the TTY confirmation prompt. `--force` accepts data-loss statements without asking, which is fine against a disposable local database and is why `push:remote` deliberately does **not** carry it.

`push:remote` prints the plan (`drizzle-kit push --explain`) and applies only after a typed `yes`. Not carrying `--force` is not enough: drizzle-kit only prompts for statements it classes as data loss, and applies everything else — `DISABLE ROW LEVEL SECURITY`, index and constraint recreates — without asking. No stdin, no apply.

There is no `generate`/`migrate` script. `generate` emitted `DROP TABLE "auth"."users" CASCADE` into every migration (an artifact of `schemaFilter: ["public"]` hiding Supabase's `auth` schema); `push` emits no `auth` DDL.

## Schema facts the code does not spell out

- `$defaultFn` / `$onUpdate` columns run in drizzle, not Postgres: they carry no DB default, so a raw SQL `INSERT` must supply them, and an `UPDATE` made by a trigger leaves `updatedAt` alone.
- `drizzle.config.ts` and `src/apply-sql.ts` both resolve their URL through `resolveSchemaConnectionUrl` (`src/connection-url.ts`): `POSTGRES_URL_NON_POOLING` (Supabase's direct connection, which it prescribes for migrations) when set, else `POSTGRES_URL` with the transaction-pooler port 6543 rewritten to session mode 5432. DDL never goes through the transaction pooler, and the two halves of a push must reach the same database. `push:test` drops `POSTGRES_URL_NON_POOLING` so it can never push the test schema to the app's database. The direct host is IPv6 unless the project has the IPv4 add-on; from an IPv4-only network leave it unset and the session-pooler fallback applies.
- User stats are the `getUserStats(text)` function in `sql/040-user-stats.sql`, not a view: the old `UserStats` view computed every user's streaks per call. Deleting a view from `drizzle-schema.ts` makes push drop it; changing one does nothing (below).
- `drizzle-client.ts`'s pool (`max: 10`, `idle_timeout: 5`, `prepare: false`) matches what production runs on Vercel Fluid against Supabase's pooler; change it only with load numbers (GitHub issue #120).
- `sql/070-legacy-password-rescue.sql` and `075-retire-legacy-auth.sql` read Supabase's `auth.users` and no-op where it is absent (a bare Postgres, the `test` database). The rescue suite creates the three columns it needs.

## Push's blind spots

**`drizzle-kit push` does NOT diff a view's body.** It creates a view that is missing and drops one deleted from the schema file, but when the name already exists it emits _nothing_, however much the SELECT changed — exit 0, no warning. Verified against a production-shaped database. So: **any view is declared `.existing()` in `drizzle-schema.ts` (for column types only) and its DDL lives in `sql/090-views.sql`.** A view written with `.as(...)` will silently rot in production while push reports success. `main` shipped a `Feed` whose drizzle copy had already drifted from the deployed view (it was missing `AND p."parentId" IS NULL`, which would have put every comment in the feed); it never broke anything _only_ because push ignored it.

Corollary: **reverting a view in `drizzle-schema.ts` rolls nothing back.** Reverting `sql/090-views.sql` and pushing does, because 090 drops and recreates the view on every push.

**Push has the same blind spot for indexes. Never change an index definition in place; rename it.** drizzle-kit 1.0.0-rc.4 skips, in push mode only, an index whose name is unchanged but whose `WHERE` changed, or whose columns, order, direction or opclass changed at the same column count: `No changes detected`, exit 0. Verified on a scratch database. Renamed, push asks "rename or create": answer **create** (`DROP` + `CREATE`); rename emits only `ALTER INDEX ... RENAME` and silently discards the new definition. Details and the production drift check are in `sql/README.md`. `push:check` cannot see either blind spot: it proves a second push is a no-op, not that the database matches the file.

## Changing production

**Order schema changes against the Vercel deploy so any build you might roll back to still runs.** Schema that new code needs (a column it writes, an FK cascade it relies on) lands _before_ the deploy. Schema that old code still names goes only _after_ production serves code that no longer uses it. A column stays declared until no build inside the rollback window declares it: drizzle names every declared column in each INSERT and each whole-row SELECT, so a rollback onto a dropped column fails every anonymous write and, in a build that loads the whole `User` row per request, every route. Verified on a scratch database. A table that old code names in one query can go sooner, if the PR's rollback steps recreate it.

**`push:remote` needs `POSTGRES_URL_NON_POOLING` in `.env.production.local`.** Supavisor drops the `lock_timeout` that `drizzle.config.ts` asks for; the direct connection keeps it, so push's own `ALTER`/`DROP` fails at 5s instead of queueing behind one slow reader and stalling every query behind it. Check it once with `SHOW lock_timeout` over that URL (it should read `5s`).

**Without the direct URL, lock-heavy DDL on a live table runs by hand first, so `push:remote` plans none of it.** Wrap the statements in `BEGIN; SET LOCAL lock_timeout = '5s'; … COMMIT;` and retry on a timeout. One table per transaction where atomicity allows: a lock already taken is held while a later statement waits out its timeout. Add a foreign key `NOT VALID`, then `VALIDATE CONSTRAINT` outside that transaction; push does not diff validation. Drop an index `CONCURRENTLY`.
