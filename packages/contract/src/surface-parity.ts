import { contract } from "./index.ts";

type Contract = typeof contract;

/** A contract procedure by its path: `todo.create`. */
type Capability = {
  [Feature in keyof Contract]: `${Feature}.${Extract<keyof Contract[Feature], string>}`;
}[keyof Contract];

/**
 * Where a way in to the product differs from the contract, each difference with a reason that would
 * convince a person who asks for the missing thing. A name the contract doesn't have fails to compile.
 */
export interface SurfaceExceptions {
  /** What the surface does that the contract has no procedure for, and why. */
  readonly extras: Readonly<Record<string, string>>;
  /** The contract's procedures the surface leaves out, and why. */
  readonly gaps: Readonly<Partial<Record<Capability, string>>>;
}

const capabilities: readonly string[] = Object.entries(contract).flatMap(([feature, procedures]) =>
  Object.keys(procedures).map((name) => `${feature}.${name}`),
);

const SHORTEST_REASON = 20;

/**
 * What is wrong with a surface that offers `offered`, one sentence each: a procedure it lacks or a
 * thing it does alone without a reason, and an exception that no longer holds. A surface's own test
 * asserts that there is nothing.
 */
export const parityProblems = ({ extras, gaps }: SurfaceExceptions, offered: Iterable<string>) => {
  const offers = new Set(offered);
  const known = new Set(capabilities);

  const lacks = capabilities.flatMap((name) =>
    offers.has(name) || Object.hasOwn(gaps, name)
      ? []
      : [`${name} is in the contract and not here. Add it, or give the reason in gaps.`],
  );

  const alone = [...offers].flatMap((name) =>
    known.has(name) || Object.hasOwn(extras, name)
      ? []
      : [
          `${name} is here and not in the contract. Declare a procedure for it, or give the reason in extras.`,
        ],
  );

  const closed = Object.keys(gaps).flatMap((name) =>
    offers.has(name) ? [`${name} is here now. Remove it from gaps.`] : [],
  );

  const gone = Object.keys(extras).flatMap((name) =>
    offers.has(name) ? [] : [`${name} is no longer here. Remove it from extras.`],
  );

  const unexplained = Object.entries({ ...extras, ...gaps }).flatMap(([name, reason]) =>
    reason.trim().length < SHORTEST_REASON ? [`${name} needs a real reason.`] : [],
  );

  return [...lacks, ...alone, ...closed, ...gone, ...unexplained];
};

const PROCEDURE =
  /\b(?:orpc\.(?<path>\w+\.\w+)\.(?:call|infiniteOptions|mutationOptions|queryOptions)|caller\.(?<called>\w+\.\w+))\(/gu;

const API_FETCH = /\bfetch\("(?<path>\/api\/[^"]+)"/gu;
const COMMENT = /\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu;

const pathsOf = (source: string, pattern: RegExp) =>
  [...source.matchAll(pattern)].map(({ groups }) => groups?.path ?? groups?.called ?? "");

/** What a hand-built app's source calls: procedures and API routes, not those a comment names. */
export const callsIn = (source: string) => {
  const code = source.replaceAll(COMMENT, "");

  return [...pathsOf(code, PROCEDURE), ...pathsOf(code, API_FETCH).map((path) => `fetch ${path}`)];
};
