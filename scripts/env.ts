const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** The variable `name`, or undefined when unset or blank. */
export const setting = (name: string) => text(process.env[name]);

/** The app a script drives, with no trailing slash: SMOKE_URL, else the local server on PORT. */
export const appUrl = () =>
  (setting("SMOKE_URL") ?? `http://localhost:${setting("PORT") ?? "3000"}`).replace(/\/$/u, "");

/** A Chromium for `pnpm prove` other than the one Playwright installed, such as a system one. */
export const chromiumPath = () => setting("PROVE_CHROMIUM");
