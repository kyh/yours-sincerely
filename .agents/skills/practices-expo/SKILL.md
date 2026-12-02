---
name: practices-expo
description: How this repo does Expo and the public docs each convention follows (SDK-pinned versions, the tsconfig and EAS build pins). Use before changing a dependency, the tsconfig or eas.json in apps/expo, so the change follows the current upstream guide.
---

# Expo practices

How this repo does it, and the public guide each choice follows. Each row is a convention, where it lives, and the upstream page that documents it.

- **Read the linked page before you build.** The link is the source of truth, not the row. If upstream has moved on, follow upstream and update the row.
- **Change the row with the code.** Adopting, dropping or changing a convention changes its row in the same commit.
- **No row without a link.** Where upstream is silent, the row says what the choice rests on instead.

`apps/expo/AGENTS.md` holds the pins the docs do not explain: NativeWind, the `expo` catalog and what an update sweep leaves unguarded.

| Practice                                                                                                                                                                                                                                                                    | Where                                                            | Upstream                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| The Expo SDK decides the version of every package it ships. They move with `expo install --fix`, never by hand, and `expo install --check` (non-zero in CI when one is behind) runs in a workflow of its own: on PRs that touch mobile dependencies, weekly, and on demand. | `apps/expo/package.json`, `.github/workflows/expo-sdk-check.yml` | [Expo CLI: version validation](https://docs.expo.dev/more/expo-cli/)                                                                     |
| The tsconfig extends `expo/tsconfig.base` first, then the repo's strict base, which wins where the two overlap. `expo customize tsconfig.json` runs before `tsc` and must leave the tracked file unchanged.                                                                 | `apps/expo/tsconfig.json`, `apps/expo` `typecheck` script        | [Expo: TypeScript](https://docs.expo.dev/guides/typescript/)                                                                             |
| EAS builds state their Node and pnpm exactly in `eas.json`: Node `26.14.0`, inside the root `devEngines.runtime` major, and pnpm equal to `packageManager`, which EAS does not read. A test holds both pins to the root manifest.                                           | `apps/expo/eas.json`, `apps/expo/src/release-pins.test.ts`       | [eas.json reference](https://docs.expo.dev/eas/json/), [EAS build infrastructure](https://docs.expo.dev/build-reference/infrastructure/) |
