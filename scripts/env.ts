import { homedir } from "node:os";
import path from "node:path";

const text = (value: string | undefined) => {
  const trimmed = value?.trim();

  return trimmed === "" ? undefined : trimmed;
};

/** The variable `name`, or undefined when unset or blank. */
export const setting = (name: string) => text(process.env[name]);

/** The app a script drives, with no trailing slash: SMOKE_URL, else the local server on PORT. */
export const appUrl = () =>
  (setting("SMOKE_URL") ?? `http://localhost:${setting("PORT") ?? "3000"}`).replace(/\/$/u, "");

/** The database this process was pointed at, or undefined when unset or blank. */
export const databaseUrl = () => setting("POSTGRES_URL");

/** A Chromium for `pnpm e2e` other than the one Playwright installed, such as a system one. */
export const chromiumPath = () => setting("E2E_CHROMIUM");

/** The Android SDK: ANDROID_HOME, else where Android Studio puts it. */
export const androidHome = () =>
  setting("ANDROID_HOME") ??
  path.join(homedir(), process.platform === "darwin" ? "Library/Android/sdk" : "Android/Sdk");

/** This process's environment plus `extra`, for a child process. */
export const childEnv = (extra: Readonly<Record<string, string>>) => ({ ...process.env, ...extra });
