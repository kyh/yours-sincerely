const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** The API origin a build is pointed at, or undefined when unset or blank. Expo inlines it. */
export const apiUrl = () => text(process.env.EXPO_PUBLIC_API_URL);

/** The port of the local web server, or undefined when unset or blank. Expo inlines it. */
export const apiPort = () => text(process.env.EXPO_PUBLIC_API_PORT);
