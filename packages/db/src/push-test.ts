import { execFileSync } from "node:child_process";
import postgres from "postgres";

import { envForSchemaPushTo, testPostgresUrl } from "./env.ts";

const url = testPostgresUrl();

if (url === undefined) {
  console.log("TEST_POSTGRES_URL is unset: no test database to push.");
  process.exit(0);
}

const maintenanceUrl = new URL(url);
const database = decodeURIComponent(maintenanceUrl.pathname.slice(1));

maintenanceUrl.pathname = "/postgres";

const sql = postgres(maintenanceUrl.toString(), { max: 1 });
const existing = await sql`select 1 from pg_database where datname = ${database}`;

if (existing.length === 0) {
  await sql`create database ${sql(database)}`;
  console.log(`Created test database "${database}".`);
}

await sql.end();

execFileSync("pnpm", ["push:apply"], { env: envForSchemaPushTo(url), stdio: "inherit" });

console.log(`Test schema pushed to "${database}".`);
