const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** The API origin a dev build overrides, inlined by Metro; undefined when unset or blank. */
export const apiUrl = text(process.env.EXPO_PUBLIC_API_URL);

/** The port of the local web server a dev build talks to. */
export const apiPort = text(process.env.EXPO_PUBLIC_API_PORT) ?? "3000";
