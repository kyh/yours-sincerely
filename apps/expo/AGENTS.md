# apps/expo

The iOS/Android native app, the one that ships. Root `AGENTS.md` holds everything shared; this file is what only matters here. The `practices-expo` skill links the upstream page behind each convention.

## Verifying

`pnpm typecheck`, `pnpm -F @repo/expo test` and `pnpm -F @repo/expo build` are the static gates, and CI runs all three. The build bundles the JavaScript for both platforms, then `scripts/check-bundle.ts` fails when a color class used in `src` has no color in a bundle (it takes the token names from the web's `packages/ui/src/styles/globals.css`, so a token missing from `src/styles.css` fails too): Expo finds the Tailwind setup by file name (`postcss.config.json`, `.js` or `.mjs`), and skips any other name without an error, leaving every `className` doing nothing. The export is plain JavaScript so the script can read it (`--no-bytecode`), and unminified because a release gives Hermes unminified code (`--no-minify`); the script then compiles it with the Hermes compiler, so code Hermes can't compile fails here too. It compiles no native code and never starts the app, so test what you touched on Android:

```sh
pnpm e2e:android                              # an emulator, unless adb already reaches a device
pnpm e2e mobile-sign-in mobile-write-letter   # against pnpm dev:web
```

`scripts/e2e/android.ts` runs `expo prebuild` (the `android/` it writes is ignored), builds the **release** app with Gradle (needs a JDK) and drives it by the words on screen: no Metro and no dev client, so it fails where the shipped app would. It installs the preview identity under an id of its own (`scripts/e2e/android-overlay`) and is uninstalled after the run, so neither the store app nor a preview build on a plugged-in phone is touched. Without hardware acceleration (a cloud session) `pnpm e2e:android` falls back to software emulation: the same Android, about fifteen minutes to boot and ten to fifteen a flow, plus half an hour for the first build, holding about 5 GB of memory. The script turns off Android's own internet check, which a sandbox blocks and which would make the app show itself offline. The flows expect a phone-width screen: from 768dp the composer is inline and has no New post button.

iOS has no harness and needs Xcode simulators. `docs/phone-testing.md` §3 is the recipe that works headlessly (direct `xcodebuild` with `CODE_SIGN_IDENTITY=-`, `simctl` deep links, `adb` on the emulator) and doubles as the Capacitor→Expo session-migration fixture.

The app types against `@repo/contract` and may not import `@repo/service` or `@repo/db` (lint enforces it): server code would bundle `next/headers`, bcrypt and postgres into Metro.

## Tests

The suites run on plain `node --test`, so `@repo/contract`'s relative imports end in `.ts`. Six of them (`api-fetch`, `api-session-races`, `legacy-session-migration`, `native-styles`, `query-policies`, `session-store`) still replace modules with `mock.module`, which is why the `test` script carries `--experimental-test-module-mocks`. They predate the no-mocks rule, which does not detect them; don't add more. New I/O gets a dependency-injected `*-core.ts` tested with in-memory fakes: `src/lib/legacy-session-migration-core.ts` is the exemplar.

## Dependency pins — do not "fix" these

- **Expo's `react`/`react-dom`/`@types/react`/`typescript` are pinned via the `expo` named catalog**, not the default one. Expo must hold SDK-blessed versions, which may diverge from web's (`typescript` is `~6.0.3` here, 7 everywhere else). `src/release-pins.test.ts` fails if Expo resolves a TypeScript other than 6.
- **The Expo SDK decides the version of every package it ships.** Move them with `pnpm -F @repo/expo exec expo install --fix`, never by hand, and re-run `pnpm -F @repo/expo exec expo install --check` after touching any mobile dependency. The `Expo SDK versions` workflow runs that check on PRs that touch `apps/expo/package.json` or `pnpm-workspace.yaml`, weekly, and on demand — not on every PR, because it goes red on its own whenever Expo ships a patch.
- **Update sweeps are only half-guarded.** `update.ignoreDeps` in `pnpm-workspace.yaml` makes `pnpm up --latest -r` skip the Expo-only names (`expo`, `expo-*`, `@expo/*`, `react-native`, `react-native-*`, `@react-native/*`, async-storage, lottie, nativewind). It matches by name, so the `expo:` catalog rows cannot be listed without freezing web: a sweep WILL bump them. Revert those rows by hand, then run the check above.
- **NativeWind is on `5.0.0-rc.1`** (exact pin) with `react-native-css@3.1.0-rc.1`, the pairing init runs on Expo SDK 58. Do not bump either without bumping both and running a real device build. Exit criterion: NativeWind 5.0.0 stable.
- **`react-native-svg` is an exact pin** — the Expo SDK 58-blessed patch; move it with the Expo SDK.
- **`eas.json` `build.base.pnpm` must match the root `packageManager`.** EAS does not read `packageManager`, and `corepack: true` without the pin installs the image's default pnpm and dies on the Corepack shim (verified on a real build). Bump both together; `src/release-pins.test.ts` fails when they drift. `build.base.node` is an exact Node `26.14.0` (EAS images default to an older Node; [infrastructure](https://docs.expo.dev/build-reference/infrastructure/)), held inside the root `devEngines` major by the same test, so pnpm and EAS's own steps run one Node. Run a `preview` build per platform after changing it.

## Releasing

Native releases run from the owner's machine only; no workflow builds, signs or submits an app, and none should. Check the inputs with `pnpm release:mobile:check:eas`, then from `apps/expo` run `eas build --profile production --platform all` (the EAS CLI is global, not a dependency). `docs/mobile-release-inputs.md` has the credentials, the store-facing checks and the manual device gates. It builds only: `eas submit` needs separate store-submission sign-off.

## Identity

`src/lib/legacy-session-migration*.ts` is the upgrade path off the legacy Capacitor app: the store build keeps the live app's bundle identity so the update inherits its WebView cookies. It must survive (root `AGENTS.md`, "Architecture decisions").
