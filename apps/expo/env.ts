const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** True for a store build: `APP_VARIANT` comes from eas.json. */
export const isStoreBuild = () => text(process.env.APP_VARIANT) === "production";

/** The path of Firebase's google-services.json, or undefined when unset or blank. */
export const googleServicesFile = () => text(process.env.GOOGLE_SERVICES_JSON);
