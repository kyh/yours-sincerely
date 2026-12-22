const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** The variables a connection URL is resolved from (`connection-url.ts`); blank counts as unset. */
export const connectionEnv = () => ({
  NODE_ENV: process.env.NODE_ENV,
  POSTGRES_URL: text(process.env.POSTGRES_URL),
  POSTGRES_URL_NON_POOLING: text(process.env.POSTGRES_URL_NON_POOLING),
});

/** The disposable database the test suites run on, or undefined when unset or blank. */
export const testPostgresUrl = () => text(process.env.TEST_POSTGRES_URL);

/** This process's environment for a child that pushes the schema to `url` alone. */
export const pushEnvFor = (url: string) => {
  // WARNING: the schema URL prefers POSTGRES_URL_NON_POOLING, which names the app's database, never this one.
  const { POSTGRES_URL_NON_POOLING: _appDatabase, ...env } = process.env;

  return { ...env, POSTGRES_URL: url };
};
