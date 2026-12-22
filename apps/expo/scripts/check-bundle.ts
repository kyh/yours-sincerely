import { globSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

const read = (pattern: string) =>
  globSync(pattern, { cwd: root }).map((file) => readFileSync(path.join(root, file), "utf-8"));

const tokens = [
  ...read("../../packages/ui/src/styles/globals.css")
    .join("")
    .matchAll(/^\s*--color-(?<name>[\w-]+):/gmu),
].map(({ groups }) => groups?.name ?? "");

const colorClass = new RegExp(
  String.raw`(?<![\w:-])(?:[a-z]+:)*(?:bg|border|text)-(?:${tokens.join("|")})(?:/\d+)?(?![\w/-])`,
  "gu",
);

const used = new Set(read("src/**/*.tsx").flatMap((source) => source.match(colorClass) ?? []));

if (used.size === 0) {
  throw new Error("Found no color classes in src: check how this script looks for them.");
}

const declares = (bundle: string, name: string) => {
  const start = bundle.indexOf(`["${name}",[{s:`);
  const rules = start === -1 ? "" : bundle.slice(start, bundle.indexOf("}]]", start));
  const color = name.includes("/") ? /"colorMix"|Color:"#/u : /\{\},"var"|[cC]olor:"#/u;

  return color.test(rules);
};

for (const platform of ["android", "ios"]) {
  const bundle = read(`dist/_expo/static/js/${platform}/*.js`).join("");
  const missing = [...used].filter((name) => !declares(bundle, name));

  if (missing.length > 0) {
    throw new Error(
      `The ${platform} bundle has no color for: ${missing.join(", ")}. See Verifying in apps/expo/AGENTS.md.`,
    );
  }
}

console.log(`Both bundles style all ${used.size} color classes.`);
