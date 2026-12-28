import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { after, it, mock } from "node:test";

const previousDev = Object.getOwnPropertyDescriptor(globalThis, "__DEV__");

after(() => {
  if (previousDev === undefined) {
    Reflect.deleteProperty(globalThis, "__DEV__");
  } else {
    Object.defineProperty(globalThis, "__DEV__", previousDev);
  }
});

Object.defineProperty(globalThis, "__DEV__", { configurable: true, value: false });

const legacyModule = "../../modules/legacy-cookie/src/legacy-cookie-module";

const imports = registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier === legacyModule ? `${specifier}.ts` : specifier, context),
});

after(() => {
  imports.deregister();
});

mock.module(legacyModule, {
  exports: { default: null },
});

const writeCheckpoint = mock.fn();

mock.module("expo-secure-store", {
  exports: {
    deleteItemAsync: async () => {
      await Promise.resolve();
    },
    getItem: () => null,
    setItem: writeCheckpoint,
  },
});

mock.method(console, "warn", () => {});

const network = mock.method(
  globalThis,
  "fetch",
  async () => await Promise.resolve(new Response("{}")),
);

const { fetchWithSession } = await import("./api-fetch.ts");

it("blocks a missing native bridge in release builds and tolerates older development clients", async () => {
  const endpoint = "https://yourssincerely.org/api/orpc/auth/workspace";

  await assert.rejects(fetchWithSession(endpoint), /migration is unavailable/u);
  assert.equal(network.mock.callCount(), 0);
  assert.equal(writeCheckpoint.mock.callCount(), 0);

  Object.defineProperty(globalThis, "__DEV__", { configurable: true, value: true });
  await fetchWithSession(endpoint);
  assert.equal(network.mock.callCount(), 1);
  assert.equal(writeCheckpoint.mock.callCount(), 0);
});
