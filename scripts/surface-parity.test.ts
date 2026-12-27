import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

import { contract } from "@repo/contract";

const REPO = path.resolve(import.meta.dirname, "..");
const SURFACES = ["web", "native"] as const;

type Surface = (typeof SURFACES)[number];

interface Exception {
  readonly on: readonly Surface[];
  readonly reason: string;
}

type Exceptions = Readonly<Record<string, Exception>>;

const PROCEDURE_EXCEPTIONS = {
  "admin/*": { on: ["web"], reason: "Moderation is desk work for the owner, done on the site." },
  "auth/signOutEverywhere": {
    on: [],
    reason: "No button on either app: resetting the password already ends every session.",
  },
  "push/*": { on: ["native"], reason: "The site sends no push; it shows the notifications page." },
} as const satisfies Exceptions;

const PAGE_EXCEPTIONS = {
  "/about": { on: ["web"], reason: "The native menu opens the site's page." },
  "/admin": { on: ["web"], reason: "Moderation is desk work for the owner, done on the site." },
  "/contact": { on: ["web"], reason: "For crawlers and agents; both menus email support instead." },
  "/privacy": { on: ["web"], reason: "The native menu opens the site's page." },
  "/profile": { on: ["native"], reason: "The tab for your own profile; web links to its id." },
  "/terms": { on: ["web"], reason: "The native menu opens the site's page." },
  "/theme-gallery": { on: ["native"], reason: "A development screen; release builds leave it." },
} as const satisfies Exceptions;

const covers = (pattern: string, name: string) =>
  pattern.endsWith("/*") ? name.startsWith(pattern.slice(0, -1)) : name === pattern;

const parityProblems = (
  names: readonly string[],
  found: Readonly<Record<Surface, ReadonlySet<string>>>,
  exceptions: Exceptions,
) => {
  const listed = Object.entries(exceptions);

  const mismatches = names.flatMap((name) => {
    const expected = listed.find(([pattern]) => covers(pattern, name))?.[1].on ?? SURFACES;

    return SURFACES.flatMap((surface) => {
      if (expected.includes(surface) === found[surface].has(name)) {
        return [];
      }

      return expected.includes(surface)
        ? [`${name} is missing on ${surface}: add it there, or list an exception with its reason`]
        : [`${name} is on ${surface}, but its exception says it is not: update the exception`];
    });
  });

  const stale = listed
    .filter(([pattern]) => !names.some((name) => covers(pattern, name)))
    .map(([pattern]) => `${pattern} no longer exists: remove its exception`);

  const unexplained = listed
    .filter(([, { reason }]) => reason.trim() === "")
    .map(([pattern]) => `${pattern} has an exception with no reason`);

  return [...mismatches, ...stale, ...unexplained];
};

const SOURCES = { native: "apps/expo/src", web: "apps/web/src" } as const satisfies Record<
  Surface,
  string
>;

const answersMachines = (file: string) => file.startsWith("app/api/") || file === "app/sitemap.ts";

const CALLS = [
  /\borpc\s*\.\s*(?<router>\w+)\s*\.\s*(?<procedure>\w+)\s*\.\s*(?:call|infiniteOptions|mutationOptions|queryOptions)\s*\(/gu,
  /\bcaller\s*\.\s*(?<router>\w+)\s*\.\s*(?<procedure>\w+)\s*\(/gu,
];

const withoutComments = (source: string) =>
  source.replaceAll(/\/\*[\s\S]*?\*\//gu, "").replaceAll(/^\s*\/\/.*$/gmu, "");

const calledFrom = (surface: Surface) => {
  const cwd = path.join(REPO, SOURCES[surface]);

  const files = globSync("**/*.{ts,tsx}", { cwd }).filter(
    (file) => !file.endsWith(".test.ts") && !answersMachines(file),
  );

  return new Set(
    files.flatMap((file) => {
      const source = withoutComments(readFileSync(path.join(cwd, file), "utf-8"));

      return CALLS.flatMap((call) =>
        [...source.matchAll(call)].map(({ groups }) => `${groups?.router}/${groups?.procedure}`),
      );
    }),
  );
};

const pagePath = (file: string) => {
  const segments = file
    .replace(/(?:^|\/)(?:page|index)\.tsx$|\.tsx$/u, "")
    .split("/")
    .filter((segment) => segment !== "" && !segment.startsWith("("))
    .map((segment) => (segment.startsWith("[") ? "[id]" : segment));

  return `/${segments.join("/")}`;
};

const pagesOf = (surface: Surface) => {
  const files = globSync(surface === "web" ? "**/page.tsx" : "**/*.tsx", {
    cwd: path.join(REPO, SOURCES[surface], "app"),
  });

  return new Set(files.filter((file) => !/^[_+]/u.test(path.basename(file))).map(pagePath));
};

test("web and native call the same procedures, or say why not", () => {
  const procedures = Object.entries(contract).flatMap(([router, routes]) =>
    Object.keys(routes).map((procedure) => `${router}/${procedure}`),
  );

  const found = { native: calledFrom("native"), web: calledFrom("web") };

  assert.deepEqual(parityProblems(procedures, found, PROCEDURE_EXCEPTIONS), []);
});

test("web and native have the same pages, or say why not", () => {
  const found = { native: pagesOf("native"), web: pagesOf("web") };
  const pages = [...found.web.union(found.native)].toSorted();

  assert.deepEqual(parityProblems(pages, found, PAGE_EXCEPTIONS), []);
});
