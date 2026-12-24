import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { user } from "@repo/db/drizzle-schema";
import { compare } from "bcryptjs";

import {
  callerFor,
  createCaller,
  runWithoutCookieScope,
} from "../test-support/router-caller.test-utils.ts";
import { createUserIfNotExists } from "./auth-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";

after(async () => {
  await db.$client.end();
});

const mintAnonymousUser = async () => {
  const displayName = `anon-${randomUUID()}`;
  assert.equal(
    await runWithoutCookieScope(
      async () => await createUserIfNotExists({ clientIp: undefined, db, user: null }, displayName),
    ),
    "reached-cookie-write",
  );

  const minted = await db.query.user.findFirst({
    columns: { email: true, id: true, passwordHash: true },
    where: { displayName },
  });

  assert.ok(minted);

  return { ...minted, cleanup: () => db.delete(user).where(eq(user.id, minted.id)) };
};

const INVALID_CREDENTIALS = { code: "UNAUTHORIZED", message: "Invalid email or password" };

test("an anonymous user is minted without a password hash", { skip: dbSuiteSkip }, async () => {
  const anonymous = await mintAnonymousUser();

  try {
    assert.equal(anonymous.email, null);
    assert.equal(anonymous.passwordHash, null);
  } finally {
    await anonymous.cleanup();
  }
});

test(
  "an anonymous user with an email but no password fails sign-in like an unknown email",
  { skip: dbSuiteSkip },
  async () => {
    const anonymous = await mintAnonymousUser();

    try {
      const email = `${anonymous.id}@example.com`;
      await db.update(user).set({ email }).where(eq(user.id, anonymous.id));

      const guest = createCaller(null);
      await assert.rejects(
        guest.auth.signInWithPassword({ email, password: "any-password-123" }),
        INVALID_CREDENTIALS,
      );
      await assert.rejects(
        guest.auth.signInWithPassword({
          email: `${randomUUID()}@example.com`,
          password: "any-password-123",
        }),
        INVALID_CREDENTIALS,
      );
    } finally {
      await anonymous.cleanup();
    }
  },
);

test(
  "an anonymous user can still claim the account through signUp",
  { skip: dbSuiteSkip },
  async () => {
    const anonymous = await mintAnonymousUser();

    try {
      const email = `${anonymous.id}@example.com`;
      const caller = await callerFor(anonymous.id);

      assert.equal(
        await runWithoutCookieScope(
          async () => await caller.auth.signUp({ email, password: "a-real-password-123" }),
        ),
        "reached-cookie-write",
      );

      const claimed = await db.query.user.findFirst({
        columns: { email: true, passwordHash: true },
        where: { id: anonymous.id },
      });

      assert.equal(claimed?.email, email);
      assert.ok(claimed.passwordHash !== null && claimed.passwordHash !== "");
      assert.ok(await compare("a-real-password-123", claimed.passwordHash));
    } finally {
      await anonymous.cleanup();
    }
  },
);

test(
  "two sign-ups racing from one anonymous session leave the first account intact",
  { skip: dbSuiteSkip },
  async () => {
    const anonymous = await mintAnonymousUser();

    try {
      const first = { email: `first-${anonymous.id}@example.com`, password: "first-password-123" };

      const second = {
        email: `second-${anonymous.id}@example.com`,
        password: "second-password-123",
      };

      const firstTab = await callerFor(anonymous.id);
      const secondTab = await callerFor(anonymous.id);

      assert.equal(
        await runWithoutCookieScope(async () => await firstTab.auth.signUp(first)),
        "reached-cookie-write",
      );

      await assert.rejects(secondTab.auth.signUp(second), {
        code: "CONFLICT",
        message: "Current user is already registered",
      });

      assert.equal(
        await runWithoutCookieScope(
          async () => await createCaller(null).auth.signInWithPassword(first),
        ),
        "reached-cookie-write",
      );
    } finally {
      await anonymous.cleanup();
    }
  },
);

test(
  "auth.workspace hands the client its viewer fields and nothing else",
  { skip: dbSuiteSkip },
  async () => {
    const anonymous = await mintAnonymousUser();

    try {
      const caller = await callerFor(anonymous.id);
      const { user: viewer } = await caller.auth.workspace();

      assert.ok(viewer);
      assert.deepEqual(Object.keys(viewer).toSorted(), [
        "disabled",
        "displayImage",
        "displayName",
        "email",
        "id",
        "isAdmin",
      ]);
      assert.equal(viewer.id, anonymous.id);
      assert.equal(viewer.isAdmin, false);
    } finally {
      await anonymous.cleanup();
    }
  },
);
