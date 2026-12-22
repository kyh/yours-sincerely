import assert from "node:assert/strict";
import { test } from "node:test";

import { SITE, WEB_ORIGIN } from "@repo/contract/site/site";

import { envSchema } from "./env.ts";

test("a malformed RESET_LINK_ORIGIN falls back to production instead of failing boot", () => {
  for (const value of ["yourssincerely.org", "https://", '"https://example.org"', "", "  "]) {
    assert.equal(
      envSchema.parse({ RESET_LINK_ORIGIN: value }).RESET_LINK_ORIGIN,
      WEB_ORIGIN,
      value,
    );
  }

  assert.equal(envSchema.parse({}).RESET_LINK_ORIGIN, WEB_ORIGIN);
});

test("a blank EXPO_ACCESS_TOKEN sends unauthenticated rather than with an empty token", () => {
  for (const value of ["", "  ", undefined]) {
    assert.equal(envSchema.parse({ EXPO_ACCESS_TOKEN: value }).EXPO_ACCESS_TOKEN, undefined);
  }

  assert.equal(envSchema.parse({ EXPO_ACCESS_TOKEN: "token" }).EXPO_ACCESS_TOKEN, "token");
});

test("a valid RESET_LINK_ORIGIN is used as given", () => {
  const origin = "https://preview.example.com";
  assert.equal(envSchema.parse({ RESET_LINK_ORIGIN: origin }).RESET_LINK_ORIGIN, origin);
});

test("reports go to the support address unless REPORT_EMAIL_TO names a valid one", () => {
  for (const value of [undefined, "", "  ", "not-an-address"]) {
    assert.equal(envSchema.parse({ REPORT_EMAIL_TO: value }).REPORT_EMAIL_TO, SITE.supportEmail);
  }

  assert.equal(
    envSchema.parse({ REPORT_EMAIL_TO: " mod@example.com " }).REPORT_EMAIL_TO,
    "mod@example.com",
  );
});
