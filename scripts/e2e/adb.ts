import { spawn } from "node:child_process";
import type { SpawnOptions } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import path from "node:path";
import { buffer, text } from "node:stream/consumers";

import { androidHome } from "../env.ts";

const ERROR_TAIL = 1500;
const ADB_WITHIN_MS = 5 * 60_000;

/** Runs a program to its end and returns what it printed; a failure carries the end of its output. */
export const run = async (file: string, args: readonly string[], options: SpawnOptions = {}) => {
  const child = spawn(file, args, { ...options, stdio: ["ignore", "pipe", "pipe"] });

  const [stdout, stderr] = await Promise.all([
    buffer(child.stdout),
    text(child.stderr),
    once(child, "close"),
  ]);

  if (child.signalCode !== null) {
    throw new Error(`${path.basename(file)} was stopped before it finished (${child.signalCode})`);
  }

  if (child.exitCode !== 0) {
    const said = `${stdout.toString("utf-8")}\n${stderr}`.trim().slice(-ERROR_TAIL);

    throw new Error(`${path.basename(file)} exited with ${child.exitCode}: ${said}`);
  }

  return stdout;
};

const adbBinary = () => {
  const bundled = path.join(androidHome(), "platform-tools/adb");

  return existsSync(bundled) ? bundled : "adb";
};

const runAdb = async (args: readonly string[], withinMs: number) =>
  await run(adbBinary(), args, { timeout: Math.max(1, Math.ceil(withinMs)) });

/** Runs one adb command and returns what it printed; it is stopped once `withinMs` is up. */
export const adb = async (args: readonly string[], withinMs = ADB_WITHIN_MS) => {
  const stdout = await runAdb(args, withinMs);

  return stdout.toString("utf-8").trim();
};

/** Runs one command on the device. */
export const shell = async (command: string, withinMs = ADB_WITHIN_MS) =>
  await adb(["shell", command], withinMs);

/** The device's screen, as a PNG. */
export const screencap = async () => await runAdb(["exec-out", "screencap", "-p"], ADB_WITHIN_MS);
