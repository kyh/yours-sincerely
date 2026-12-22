import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { inSequence } from "@repo/contract/in-sequence";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";

import { openAppSession } from "../app-session.ts";
import type { AppSession } from "../app-session.ts";
import { appUrl, chromiumPath, databaseUrl } from "../env.ts";
import { installAndroidApp } from "./android.ts";
import { FLOWS } from "./flows.ts";
import type { AndroidFlow, BrowserFlow, Flow, FlowName } from "./flows.ts";

const LOCAL_DATABASE_HOSTS = new Set(["127.0.0.1", "localhost"]);

const EVIDENCE_DIR = path.resolve(import.meta.dirname, "../../.evidence");

const BASE_URL = appUrl();

const VIEWPORT = { height: 900, width: 1280 };

const USAGE = `pnpm e2e --list            the feature map: every flow, its route and its files
pnpm e2e <flow> [flow...]  drive those flows: the site, or the Android app
pnpm e2e --all             drive every flow

Evidence lands in .evidence/<flow>/: before.png, after.png, a11y.txt, result.json.
Needs a running server (pnpm dev:web) with the schema pushed; PORT or SMOKE_URL picks
another local one. The mobile flows need an Android device too: pnpm e2e:android boots
an emulator. It writes, then deletes the users it made.`;

const isFlowName = (name: string): name is FlowName => Object.hasOwn(FLOWS, name);

const printMap = () => {
  const flows: [string, Flow][] = Object.entries(FLOWS);

  const rows = flows.map(([name, flow]) =>
    [
      `${name} — ${flow.summary}`,
      `  on:    ${flow.surface ?? "web"}`,
      `  as:    ${flow.surface === "android" ? "member" : flow.visitor}`,
      `  route: ${flow.route}`,
      ...flow.files.map((file) => `  file:  ${file}`),
    ].join("\n"),
  );

  process.stdout.write(`${rows.join("\n\n")}\n`);
};

const deleteUsers = async (sessions: readonly AppSession[]) => {
  const failures: unknown[] = [];

  await inSequence(sessions, async (session) => {
    try {
      await session.deleteOwnUser();
    } catch (error) {
      failures.push(error);
    }
  });

  if (failures.length > 0) {
    throw new AggregateError(failures, "could not delete every user this flow made");
  }
};

const evidenceDirOf = async (name: FlowName) => {
  const dir = path.join(EVIDENCE_DIR, name);

  await rm(dir, { force: true, recursive: true });
  await mkdir(dir, { recursive: true });

  return dir;
};

const credentialsOf = (stamp: string) => ({
  email: `e2e-${stamp}@example.com`,
  password: `e2e-${stamp}-password`,
});

interface Result {
  readonly consoleErrors: readonly string[];
  readonly durationMs: number;
  readonly error: string | null;
  readonly flow: FlowName;
  readonly passed: boolean;
  readonly seen: readonly string[];
  readonly url: string | null;
}

const record = async (dir: string, result: Result) => {
  await writeFile(path.join(dir, "result.json"), `${JSON.stringify(result, null, 2)}\n`);

  return result;
};

const driveBrowser = async (browser: Browser, name: FlowName, flow: BrowserFlow) => {
  const dir = await evidenceDirOf(name);
  const stamp = Date.now().toString(36);
  const startedAt = performance.now();
  const consoleErrors: string[] = [];

  const stranger = openAppSession(BASE_URL);
  const visitor = openAppSession(BASE_URL);
  const context = await browser.newContext({ viewport: VIEWPORT });

  const settle = async (page: Page) => {
    const flowContext = { baseUrl: BASE_URL, page, stamp, stranger, visitor };

    try {
      if (flow.visitor === "member") {
        await visitor.client.auth.signUp(credentialsOf(stamp));
      }

      const start = await flow.start(flowContext);

      await context.addCookies(
        [...visitor.cookies].map(([cookie, value]) => ({ name: cookie, url: BASE_URL, value })),
      );
      await page.goto(`${BASE_URL}${start}`, { waitUntil: "networkidle" });
      await page.screenshot({ caret: "initial", path: path.join(dir, "before.png") });

      return { error: null, seen: await flow.run(flowContext) };
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error), seen: [] };
    }
  };

  const cleanUp = async () => {
    const browserCookies = await context.cookies(BASE_URL);

    const browserSession = openAppSession(
      BASE_URL,
      browserCookies.map((cookie) => [cookie.name, cookie.value] as const),
    );

    await context.close();
    await deleteUsers([browserSession, visitor, stranger]);
  };

  try {
    const page = await context.newPage();

    page.on("console", (message) => {
      if (message.type() === "error") {
        consoleErrors.push(message.text());
      }
    });
    page.on("pageerror", (error) => consoleErrors.push(error.message));

    const { error, seen } = await settle(page);

    await page.screenshot({ caret: "initial", fullPage: true, path: path.join(dir, "after.png") });
    await writeFile(path.join(dir, "a11y.txt"), await page.locator("body").ariaSnapshot());

    return await record(dir, {
      consoleErrors,
      durationMs: Math.round(performance.now() - startedAt),
      error,
      flow: name,
      passed: error === null,
      seen,
      url: page.url(),
    });
  } finally {
    await cleanUp();
  }
};

type InstalledApp = Awaited<ReturnType<typeof installAndroidApp>>;

const androidOnce = () => {
  let installed: InstalledApp | null = null;

  return {
    app: async () => {
      installed ??= await installAndroidApp(BASE_URL);

      return installed;
    },
    uninstall: async () => {
      await installed?.uninstall();
    },
  };
};

type AndroidOnce = ReturnType<typeof androidOnce>;

const attempt = async <T>(step: () => Promise<T>, otherwise: T) => {
  try {
    return { error: null, value: await step() };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error), value: otherwise };
  }
};

const driveAndroid = async (android: AndroidOnce, name: FlowName, flow: AndroidFlow) => {
  const dir = await evidenceDirOf(name);
  const stamp = Date.now().toString(36);
  const startedAt = performance.now();
  const visitor = openAppSession(BASE_URL);

  try {
    const setup = await attempt<InstalledApp | null>(android.app, null);

    if (setup.value === null) {
      return await record(dir, {
        consoleErrors: [],
        durationMs: Math.round(performance.now() - startedAt),
        error: setup.error,
        flow: name,
        passed: false,
        seen: [],
        url: null,
      });
    }

    const { app, open, outline, readErrors, screenshot, stop } = setup.value;
    const credentials = credentialsOf(stamp);

    const ran = await attempt<readonly string[]>(async () => {
      await visitor.client.auth.signUp(credentials);
      await open();
      await screenshot(path.join(dir, "before.png"));

      return await flow.run({ app, ...credentials, stamp });
    }, []);

    const logged = await attempt<readonly string[]>(readErrors, []);

    const kept = await attempt(async () => {
      await screenshot(path.join(dir, "after.png"));
      await writeFile(path.join(dir, "a11y.txt"), await outline());
      await stop();
    }, undefined);

    const lost = logged.error ?? kept.error;

    const error =
      ran.error ?? (lost === null ? null : `the flow ran, but its evidence is short: ${lost}`);

    return await record(dir, {
      consoleErrors: logged.value,
      durationMs: Math.round(performance.now() - startedAt),
      error,
      flow: name,
      passed: error === null,
      seen: ran.value,
      url: null,
    });
  } finally {
    await deleteUsers([visitor]);
  }
};

const chromiumOnce = () => {
  let launched: Browser | null = null;

  return {
    browser: async () => {
      const executablePath = chromiumPath();

      launched ??= await chromium.launch(executablePath === undefined ? {} : { executablePath });

      return launched;
    },
    close: async () => {
      await launched?.close();
    },
  };
};

type ChromiumOnce = ReturnType<typeof chromiumOnce>;

const drive = async (web: ChromiumOnce, android: AndroidOnce, name: FlowName) => {
  const flow: Flow = FLOWS[name];

  return flow.surface === "android"
    ? await driveAndroid(android, name, flow)
    : await driveBrowser(await web.browser(), name, flow);
};

const runFlow = async (web: ChromiumOnce, android: AndroidOnce, name: FlowName) => {
  const result = await drive(web, android, name);
  const mark = result.passed ? "✓" : "✗";

  process.stdout.write(`${mark} ${name} (${result.durationMs} ms) → .evidence/${name}/\n`);

  if (result.error !== null) {
    process.stdout.write(`  ${result.error}\n`);
  }

  if (result.consoleErrors.length > 0) {
    process.stdout.write(`  console errors: ${result.consoleErrors.length} (see result.json)\n`);
  }

  return result.passed;
};

const refusalOfTarget = () => {
  if (new URL(BASE_URL).hostname !== "localhost") {
    return `${BASE_URL} is not localhost: flows write to the app they drive, so e2e drives only a local one`;
  }

  const database = URL.parse(databaseUrl() ?? "");
  // WARNING: postgres.js connects to a `host` parameter over the URL's own host
  const overrides = database?.searchParams.getAll("host").filter((host) => host !== "") ?? [];

  if (![database?.hostname ?? "", ...overrides].every((host) => LOCAL_DATABASE_HOSTS.has(host))) {
    return "POSTGRES_URL is not this machine's: flows write to the database, so e2e uses only a local one";
  }

  return null;
};

const main = async () => {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { all: { type: "boolean" }, help: { type: "boolean" }, list: { type: "boolean" } },
  });

  if (values.list === true) {
    printMap();

    return 0;
  }

  const names = values.all === true ? Object.keys(FLOWS) : positionals;
  const unknown = names.filter((name) => !isFlowName(name));

  if (values.help === true || names.length === 0 || unknown.length > 0) {
    const problem = unknown.length > 0 ? `unknown flow: ${unknown.join(", ")}\n\n` : "";

    process.stderr.write(`${problem}${USAGE}\n`);

    return values.help === true ? 0 : 2;
  }

  const refusal = refusalOfTarget();

  if (refusal !== null) {
    process.stderr.write(`${refusal}\n`);

    return 2;
  }

  const web = chromiumOnce();
  const android = androidOnce();

  try {
    const passed: boolean[] = [];

    await inSequence(names.filter(isFlowName), async (name) => {
      passed.push(await runFlow(web, android, name));
    });

    return passed.every(Boolean) ? 0 : 1;
  } finally {
    await web.close();
    await android.uninstall();
  }
};

process.exitCode = await main();
