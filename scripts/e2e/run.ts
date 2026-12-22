import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { inSequence } from "@repo/contract/in-sequence";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";

import { openAppSession } from "../app-session.ts";
import type { AppSession } from "../app-session.ts";
import { appUrl, chromiumPath, databaseUrl } from "../env.ts";
import { FLOWS } from "./flows.ts";
import type { Flow, FlowName } from "./flows.ts";

const EVIDENCE_DIR = path.resolve(import.meta.dirname, "../../.evidence");

const BASE_URL = appUrl();

const VIEWPORT = { height: 900, width: 1280 };

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);

const USAGE = `pnpm e2e --list            the feature map: every flow, its route and its files
pnpm e2e <flow> [flow...]  drive those flows in Chromium
pnpm e2e --all             drive every flow

Evidence lands in .evidence/<flow>/: before.png, after.png, a11y.txt, result.json.
Needs a running server (pnpm dev:web) with the schema pushed; PORT or SMOKE_URL picks
another local one. It writes, then deletes the users it made.`;

const isFlowName = (name: string): name is FlowName => Object.hasOwn(FLOWS, name);

const printMap = () => {
  const rows = Object.entries(FLOWS).map(([name, flow]) =>
    [
      `${name} — ${flow.summary}`,
      `  as:    ${flow.visitor}`,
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

const drive = async (browser: Browser, name: FlowName, flow: Flow) => {
  const dir = path.join(EVIDENCE_DIR, name);
  const stamp = Date.now().toString(36);
  const startedAt = performance.now();
  const consoleErrors: string[] = [];

  await rm(dir, { force: true, recursive: true });
  await mkdir(dir, { recursive: true });

  const stranger = openAppSession(BASE_URL);
  const visitor = openAppSession(BASE_URL);
  const context = await browser.newContext({ viewport: VIEWPORT });

  const settle = async (page: Page) => {
    const flowContext = { baseUrl: BASE_URL, page, stamp, stranger, visitor };

    try {
      if (flow.visitor === "member") {
        await visitor.client.auth.signUp({
          email: `e2e-${stamp}@example.com`,
          password: `e2e-${stamp}-password`,
        });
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

    const result = {
      consoleErrors,
      durationMs: Math.round(performance.now() - startedAt),
      error,
      flow: name,
      passed: error === null,
      seen,
      url: page.url(),
    };

    await writeFile(path.join(dir, "result.json"), `${JSON.stringify(result, null, 2)}\n`);

    return result;
  } finally {
    await cleanUp();
  }
};

const runFlow = async (browser: Browser, name: FlowName) => {
  const result = await drive(browser, name, FLOWS[name]);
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
  if (!LOCAL_HOSTS.has(new URL(BASE_URL).hostname)) {
    return `${BASE_URL} is not this machine: flows write to the app they drive, so e2e drives only a local one`;
  }

  const databaseHost = URL.parse(databaseUrl() ?? "")?.hostname ?? "";

  if (!LOCAL_HOSTS.has(databaseHost)) {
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

  const executablePath = chromiumPath();
  const browser = await chromium.launch(executablePath === undefined ? {} : { executablePath });

  try {
    const passed: boolean[] = [];

    await inSequence(names.filter(isFlowName), async (name) => {
      passed.push(await runFlow(browser, name));
    });

    return passed.every(Boolean) ? 0 : 1;
  } finally {
    await browser.close();
  }
};

process.exitCode = await main();
