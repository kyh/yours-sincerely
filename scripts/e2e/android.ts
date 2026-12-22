import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

import { androidHome, childEnv, LOCAL_HOSTS } from "../env.ts";
import { adb, run, screencap, shell } from "./adb.ts";
import { outlineOf, parseUiTree } from "./ui-tree.ts";

const EXPO_DIR = path.resolve(import.meta.dirname, "../../apps/expo");
const NATIVE_DIR = path.join(EXPO_DIR, "android");
const E2E_BUILD = path.join(import.meta.dirname, "android-overlay/init.gradle");
const APK_DIR = path.join(NATIVE_DIR, "app/build/outputs/apk/release");

const DEVICE_PORT = 47_300;
const DEVICE_ORIGIN = `http://localhost:${DEVICE_PORT}`;

const ANY_WORDS = "";
const SEEN_WITHIN_MS = 240_000;

/** What a mobile flow drives: the app on a device, by the words on its screen. */
export interface AndroidApp {
  /** Waits until `text` is on screen and returns it. */
  readonly see: (text: string) => Promise<string>;
  /** Waits until no words on screen include `text`. */
  readonly gone: (text: string) => Promise<void>;
  /** Waits for `text`, then taps it: the words that are exactly `text` when there are any. */
  readonly tap: (text: string) => Promise<void>;
  /** Types into the focused field. */
  readonly type: (text: string) => Promise<void>;
  /** Kills the app and starts it again: only what it stored survives. */
  readonly restart: () => Promise<void>;
}

const requireDevice = async () => {
  try {
    if ((await shell("getprop sys.boot_completed")) === "1") {
      return;
    }
  } catch (error) {
    const reason = error instanceof Error ? error.message.split("\n")[0] : String(error);

    throw new Error(
      `no Android device answered adb (${reason}). ` +
        "Start an emulator or plug in a device: apps/expo/AGENTS.md (Verifying) says how, cloud container included.",
      { cause: error },
    );
  }

  throw new Error("the Android device is still booting: wait for `sys.boot_completed`");
};

const build = async () => {
  const abi = await shell("getprop ro.product.cpu.abi");

  try {
    await run(
      "pnpm",
      ["exec", "expo", "prebuild", "--platform", "android", "--no-install", "--no-clean"],
      {
        cwd: EXPO_DIR,
        env: childEnv({ CI: "1", GOOGLE_SERVICES_JSON: "" }),
      },
    );
    await run(
      path.join(NATIVE_DIR, "gradlew"),
      [
        ":app:assembleRelease",
        "--init-script",
        E2E_BUILD,
        "--no-daemon",
        "-Pkotlin.compiler.execution.strategy=in-process",
        `-PreactNativeArchitectures=${abi}`,
        ...["Analyze", "Report", ""].flatMap((step) => ["-x", `lintVital${step}Release`]),
        "-Dorg.gradle.jvmargs=-Xmx4g -XX:MaxMetaspaceSize=1536m",
      ],
      {
        cwd: NATIVE_DIR,
        env: childEnv({
          ANDROID_HOME: androidHome(),
          EXPO_PUBLIC_API_URL: DEVICE_ORIGIN,
          GOOGLE_SERVICES_JSON: "",
        }),
      },
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);

    throw new Error(`the Android release build failed: ${reason}`, { cause: error });
  }

  const built = z
    .object({
      applicationId: z.string(),
      elements: z.tuple([z.object({ outputFile: z.string() })]),
    })
    .parse(JSON.parse(await readFile(path.join(APK_DIR, "output-metadata.json"), "utf-8")));

  return {
    apk: path.join(APK_DIR, built.elements[0].outputFile),
    applicationId: built.applicationId,
  };
};

const readScreen = async (withinMs = SEEN_WITHIN_MS) => {
  try {
    return parseUiTree(await adb(["exec-out", "uiautomator dump /dev/tty"], withinMs));
  } catch {
    return [];
  }
};

const deadlineFromNow = () => performance.now() + SEEN_WITHIN_MS;

const find = async (text: string, deadline = deadlineFromNow()) => {
  const shown = await readScreen(deadline - performance.now());

  const found =
    shown.find((node) => node.text === text) ?? shown.find((node) => node.text.includes(text));

  if (found !== undefined) {
    return found;
  }

  if (performance.now() > deadline) {
    const words = shown.map((node) => node.text).join(" | ");

    throw new Error(
      `"${text}" never came on screen; last saw: ${words === "" ? "nothing" : words}`,
    );
  }

  return await find(text, deadline);
};

const waitUntilGone = async (text: string, deadline = deadlineFromNow()) => {
  const shown = await readScreen(deadline - performance.now());

  if (shown.length > 0 && !shown.some((node) => node.text.includes(text))) {
    return;
  }

  if (performance.now() > deadline) {
    throw new Error(`"${text}" never left the screen`);
  }

  await waitUntilGone(text, deadline);
};

const quoted = (value: string) => `'${value.replaceAll("'", String.raw`'\''`)}'`;

const LAUNCH = "-a android.intent.action.MAIN -c android.intent.category.LAUNCHER";

const launcherActivity = async (applicationId: string) => {
  const resolved = await shell(`cmd package resolve-activity --brief ${LAUNCH} ${applicationId}`);
  const activity = resolved.split("\n").at(-1)?.trim();

  if (activity === undefined || !activity.startsWith(`${applicationId}/`)) {
    throw new Error(`${applicationId} has no activity to launch`);
  }

  return activity;
};

const startActivity = async (intent: string) => {
  const said = await shell(`am start -W ${intent}`);

  if (/^Error/mu.test(said)) {
    throw new Error("Android could not start the app");
  }
};

/**
 * Builds the release app under an id of its own and installs it on the device adb reaches, wired to
 * the dev server; the developer's own copy of the app is left alone.
 * `open` starts it with nothing stored, as a first launch does, and waits out the splash screen.
 */
export const installAndroidApp = async (baseUrl: string) => {
  const { hostname, port } = new URL(baseUrl);

  if (!LOCAL_HOSTS.has(hostname)) {
    throw new Error(`mobile flows drive the local dev server, not ${baseUrl}`);
  }

  await requireDevice();

  const { apk, applicationId } = await build();

  await adb(["install", "-r", apk]);
  await adb(["reverse", `tcp:${DEVICE_PORT}`, `tcp:${port || "80"}`]);

  const activity = await launcherActivity(applicationId);

  const start = async () => {
    await startActivity(`-n ${activity}`);
  };

  const app = {
    gone: async (text) => {
      await waitUntilGone(text);
    },
    restart: async () => {
      await shell(`am force-stop ${applicationId}`);
      await start();
    },
    see: async (text) => {
      const { text: seen } = await find(text);

      return seen;
    },
    tap: async (text) => {
      const { center } = await find(text);

      await shell(`input tap ${center.x} ${center.y}`);
    },
    type: async (text) => {
      await shell(`input text ${quoted(text.replaceAll(" ", "%s"))}`);
    },
  } satisfies AndroidApp;

  return {
    app,
    open: async () => {
      await shell(`pm clear ${applicationId}`);
      await adb(["logcat", "-c"]);
      await start();
      await find(ANY_WORDS);
    },
    outline: async () => outlineOf(await readScreen()),
    readErrors: async () => {
      const log = await adb([
        "logcat",
        "-d",
        "-v",
        "raw",
        "-s",
        "ReactNativeJS:E",
        "AndroidRuntime:E",
      ]);

      return log.split("\n").filter((line) => line !== "" && !line.startsWith("---------"));
    },
    screenshot: async (file: string) => {
      await writeFile(file, await screencap());
    },
    stop: async () => {
      await shell(`am force-stop ${applicationId}`);
    },
    uninstall: async () => {
      await adb(["reverse", "--remove", `tcp:${DEVICE_PORT}`]);
      await adb(["uninstall", applicationId]);
    },
  };
};
