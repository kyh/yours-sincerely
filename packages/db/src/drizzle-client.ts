import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { resolveRuntimeConnectionUrl } from "./connection-url.ts";
import { relations } from "./drizzle-relations.ts";
import { runtimeDatabaseEnv } from "./env.ts";

const client = postgres(resolveRuntimeConnectionUrl(runtimeDatabaseEnv()), {
  idle_timeout: 5,
  max: 10,
  prepare: false,
});

/** `relations`, not `schema`: in drizzle 1.0 the relation graph is what powers
    `db.query.<table>`, and it carries every table in the schema. */
export const db = drizzle({
  client,
  relations,
});

export type Db = typeof db;
