const testPostgresUrl = process.env.TEST_POSTGRES_URL;
const isUnset = testPostgresUrl === undefined || testPostgresUrl === "";

if (isUnset && process.env.CI !== undefined && process.env.CI !== "") {
  throw new Error("CI must run the database suites: set TEST_POSTGRES_URL.");
}

// WARNING: the routers and fixtures write through the app's connection, so under test it must be the test database.
if (!isUnset && process.env.POSTGRES_URL !== testPostgresUrl) {
  throw new Error("POSTGRES_URL must equal TEST_POSTGRES_URL under test: run `pnpm test`.");
}

/**
 * `skip` for a test that needs a real database: it runs only when TEST_POSTGRES_URL names a
 * disposable Postgres with the schema pushed. CI must set it, so there an unset one throws.
 */
export const dbSuiteSkip = isUnset ? "TEST_POSTGRES_URL is unset" : false;
