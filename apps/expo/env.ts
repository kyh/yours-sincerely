const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** Whether this is the store app, whose identity the live app's users update into. */
export const isStoreBuild = () => text(process.env.APP_VARIANT) === "production";

/** The Firebase Android config file, or undefined when unset or blank. */
export const googleServicesFile = () => text(process.env.GOOGLE_SERVICES_JSON);
