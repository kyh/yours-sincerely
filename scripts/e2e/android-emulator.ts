import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync } from "node:fs";
import { mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { androidHome, childEnv } from "../env.ts";
import { adb, run, shell } from "./adb.ts";

const SDK = androidHome();
const REPOSITORY = "https://dl.google.com/android/repository";
const SDKMANAGER = path.join(SDK, "cmdline-tools/latest/bin/sdkmanager");
const AVDMANAGER = path.join(SDK, "cmdline-tools/latest/bin/avdmanager");
const EMULATOR = path.join(SDK, "emulator/emulator");
const LOG = path.join(tmpdir(), "e2e-android-emulator.log");

const AVD = "yours-sincerely-e2e";
const ABI = process.arch === "arm64" ? "arm64-v8a" : "x86_64";
const IMAGE = `system-images;android-34;default;${ABI}`;

const BOOT_BUDGET_MS = 30 * 60_000;
const POLL_MS = 3000;
const ANSWER_WITHIN_MS = 60_000;

const WIFI = "AndroidWifi";
const WIFI_ON = "cmd wifi status | grep -q '^Wifi is enabled' && echo on";

const ONLINE =
  "dumpsys connectivity | grep 'NetworkAgentInfo{' | grep -q '&VALIDATED' && echo online";

const HEADLESS_FLAGS = [
  "-no-window",
  "-no-audio",
  "-no-boot-anim",
  "-no-snapshot",
  "-wipe-data",
  "-gpu",
  "swiftshader_indirect",
  "-memory",
  "3072",
  "-cores",
  "4",
];

const SOFTWARE_FLAGS = ["-accel", "off", "-skin", "540x1140", "-vsync-rate", "10"];
const SOFTWARE_TIMEOUT_MULTIPLIER = 50;
const SOFTWARE_DENSITY = 220;

const env = childEnv({ ANDROID_HOME: SDK, ANDROID_SDK_ROOT: SDK });

const say = (line: string) => {
  process.stdout.write(`${line}\n`);
};

const installCommandLineTools = async () => {
  const platform = process.platform === "darwin" ? "mac" : "linux";
  const index = await fetch(`${REPOSITORY}/repository2-3.xml`);

  const listing = await index.text();

  const names = [
    ...listing.matchAll(
      new RegExp(String.raw`commandlinetools-${platform}-(?<build>\d+)_latest\.zip`, "gu"),
    ),
  ];

  const [newest] = names.toSorted((a, b) => Number(b.groups?.build) - Number(a.groups?.build));

  if (newest === undefined) {
    throw new Error(`no Android command-line tools for ${platform} at ${REPOSITORY}`);
  }

  await mkdir(SDK, { recursive: true });

  const dir = await mkdtemp(path.join(SDK, ".tools-"));
  const zip = path.join(dir, "tools.zip");
  const download = await fetch(`${REPOSITORY}/${newest[0]}`);

  await writeFile(zip, Buffer.from(await download.arrayBuffer()));
  await run("unzip", ["-q", zip, "-d", dir]);
  await mkdir(path.join(SDK, "cmdline-tools"), { recursive: true });
  await rename(path.join(dir, "cmdline-tools"), path.join(SDK, "cmdline-tools/latest"));
  await rm(dir, { force: true, recursive: true });
};

const answering = (file: string, args: readonly string[], answer: string) => {
  const interactive = process.stdin.isTTY;

  const { status } = spawnSync(file, args, {
    env,
    input: interactive ? undefined : answer,
    stdio: [interactive ? "inherit" : "pipe", interactive ? "inherit" : "ignore", "inherit"],
  });

  if (status !== 0) {
    throw new Error(`${path.basename(file)} ${args.join(" ")} exited with ${status}`);
  }
};

const install = async () => {
  if (!existsSync(SDKMANAGER)) {
    say(`installing the Android command-line tools into ${SDK}`);
    await installCommandLineTools();
  }

  const image = path.join(SDK, ...IMAGE.split(";"));

  if (![EMULATOR, image, path.join(SDK, "platform-tools/adb")].every((file) => existsSync(file))) {
    say(
      "installing the emulator and an Android image; without a terminal, its licenses are accepted",
    );
    answering(SDKMANAGER, ["emulator", "platform-tools", IMAGE], "y\n".repeat(20));
  }

  const avds = await run(EMULATOR, ["-list-avds"], { env });

  if (!avds.toString("utf-8").split("\n").includes(AVD)) {
    answering(AVDMANAGER, ["create", "avd", "-n", AVD, "-k", IMAGE, "-d", "pixel_5"], "no\n");
  }
};

const isAccelerated = async () => {
  try {
    await run(EMULATOR, ["-accel-check"], { env });

    return true;
  } catch {
    return false;
  }
};

const start = (accelerated: boolean) => {
  const log = openSync(LOG, "w");

  const emulator = spawn(
    EMULATOR,
    ["-avd", AVD, ...HEADLESS_FLAGS, ...(accelerated ? [] : SOFTWARE_FLAGS)],
    {
      detached: true,
      env: accelerated ? env : { ...env, ANDROID_I_WANT_MY_TCG: "yes" },
      stdio: ["ignore", log, log],
    },
  );

  emulator.unref();

  return emulator;
};

const answers = async (command: string, wanted: string, withinMs = ANSWER_WITHIN_MS) => {
  try {
    return (await shell(command, withinMs)) === wanted;
  } catch {
    return false;
  }
};

const until = async (
  emulator: ReturnType<typeof start>,
  command: string,
  wanted: string,
  deadline: number,
) => {
  const withinMs = Math.min(ANSWER_WITHIN_MS, deadline - performance.now());

  if (await answers(command, wanted, withinMs)) {
    return;
  }

  if (emulator.exitCode !== null || performance.now() > deadline) {
    throw new Error(`the emulator did not come up: see ${LOG}`);
  }

  await sleep(POLL_MS);
  await until(emulator, command, wanted, deadline);
};

const setUp = async (
  emulator: ReturnType<typeof start>,
  accelerated: boolean,
  deadline: number,
) => {
  await until(emulator, "echo up", "up", deadline);

  if (!accelerated) {
    await Promise.allSettled([adb(["root"])]);
    await until(emulator, "id -u", "0", deadline);
    await shell(`setprop ro.hw_timeout_multiplier ${SOFTWARE_TIMEOUT_MULTIPLIER}`);
  }

  await until(emulator, "getprop sys.boot_completed", "1", deadline);

  if (!accelerated) {
    await shell(`wm density ${SOFTWARE_DENSITY}`);
  }

  await shell(
    [
      ...["window_animation_scale", "transition_animation_scale", "animator_duration_scale"].map(
        (scale) => `settings put global ${scale} 0`,
      ),
      "settings put global hide_error_dialogs 1",
      "settings put global captive_portal_mode 0",
      "svc data disable",
      "svc wifi disable; svc wifi enable",
      "svc power stayon true",
      "locksettings set-disabled true",
    ].join("; "),
  );
  await until(emulator, WIFI_ON, "on", deadline);
  await shell(`cmd wifi connect-network ${WIFI} open`);
  await until(emulator, ONLINE, "online", deadline);
};

const stop = ({ pid }: ReturnType<typeof start>) => {
  if (pid === undefined) {
    return;
  }

  try {
    process.kill(-pid);
  } catch {
    say("the emulator had already stopped");
  }
};

const main = async () => {
  if (await answers("getprop sys.boot_completed", "1")) {
    say("a device is already up");

    return;
  }

  await install();

  const listed = await adb(["devices"]);

  if (/^\S+\t/mu.test(listed)) {
    throw new Error(`a device is attached but not ready; wait for it or detach it:\n${listed}`);
  }

  const accelerated = await isAccelerated();
  const deadline = performance.now() + BOOT_BUDGET_MS;

  say(accelerated ? "booting" : "booting without hardware acceleration: ten to fifteen minutes");

  const emulator = start(accelerated);

  try {
    await setUp(emulator, accelerated, deadline);
  } catch (error) {
    stop(emulator);

    throw error;
  }

  say("booted: pnpm e2e mobile-sign-in; adb emu kill stops it");
};

await main();
