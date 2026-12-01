import type { Config } from "drizzle-kit";

import { resolveSchemaConnectionUrl, withLockTimeout } from "./src/connection-url.ts";

const schemaUrl = resolveSchemaConnectionUrl({
  POSTGRES_URL: process.env.POSTGRES_URL,
  POSTGRES_URL_NON_POOLING: process.env.POSTGRES_URL_NON_POOLING,
});

/** There is no `out`, and no `generate`/`migrate` script, because this schema is
    declared rather than accumulated: `drizzle-kit push` syncs tables, columns and
    indexes from the file below (but not an index redefined under its old name:
    see `sql/README.md`), and `sql/` holds everything push cannot express
    (functions, triggers, grants, views). `pnpm -F db push` runs both. Nothing is
    replayed, so there is no migration history to drift from the schema.

    Dropping `generate` also retired the standing footgun that it emitted
    `DROP TABLE "auth"."users" CASCADE` into every generated migration — an
    artifact of `schemaFilter` below hiding Supabase's `auth` schema, which made
    drizzle-kit believe the table was an orphan. Each migration had that line
    commented out by hand. `push` never had the bug: verified against a
    production-shaped database, it emits no `auth` DDL at all. */
export default {
  dbCredentials: {
    /** drizzle-kit applies each statement on its own and sets no lock_timeout, so
        a DROP INDEX or ALTER TABLE queued behind one slow reader blocks every
        reader after it: the outage `apply-sql.ts` prevents with `SET LOCAL`.
        drizzle-kit has no session hook, so the setting rides in the startup
        packet. Verified on a direct connection: a DROP INDEX behind a held reader
        lock fails at the timeout instead of queueing. Supavisor (local 2.9.7,
        session and transaction mode) accepts the option but DROPS it —
        `SHOW lock_timeout` reads 0 — which is why production pushes go over
        `POSTGRES_URL_NON_POOLING`, the direct connection. Without it this falls
        back to the pooler and is no protection: run lock-heavy DDL by hand first
        (e.g. `DROP INDEX CONCURRENTLY`) so push plans none. */
    url: withLockTimeout(schemaUrl, "5s"),
  },
  dialect: "postgresql",
  schema: "./src/drizzle-schema.ts",
  schemaFilter: ["public"],
} satisfies Config;
