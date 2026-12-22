const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** What the app's own connection resolves from. `resolveRuntimeConnectionUrl` decides the fallback. */
export const runtimeDatabaseEnv = () => ({
  NODE_ENV: process.env.NODE_ENV,
  POSTGRES_URL: text(process.env.POSTGRES_URL),
});

/** What a schema push resolves from: the direct URL when there is one, else the app's. */
export const schemaDatabaseEnv = () => ({
  POSTGRES_URL: text(process.env.POSTGRES_URL),
  POSTGRES_URL_NON_POOLING: text(process.env.POSTGRES_URL_NON_POOLING),
});

/** The app's database, or undefined when unset or blank. */
export const postgresUrl = () => text(process.env.POSTGRES_URL);

/** The disposable database the test suites run on, or undefined when unset or blank. */
export const testPostgresUrl = () => text(process.env.TEST_POSTGRES_URL);

/** Whether this run is CI's, where a skipped database suite would hide a failure. */
export const runsInCi = () => text(process.env.CI) !== undefined;

/** This process's environment for a child that pushes the schema to `url` alone. */
export const envForSchemaPushTo = (url: string) => {
  // WARNING: the schema URL prefers POSTGRES_URL_NON_POOLING, which names the app's database, never this one.
  const { POSTGRES_URL_NON_POOLING: _appDatabase, ...appEnv } = process.env;

  return { ...appEnv, POSTGRES_URL: url };
};
