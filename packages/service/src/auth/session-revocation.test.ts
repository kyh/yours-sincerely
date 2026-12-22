import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, inArray } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { token as tokenTable, user } from "@repo/db/drizzle-schema";

import { createCaller, runWithoutCookieScope } from "../test-support/router-caller.test-utils.ts";
import { hashResetToken } from "./password-reset-core.ts";
import { sessionEnv } from "./env.ts";
import { authenticateSessionValue } from "./session.ts";
import {
  deriveKey,
  encodeSessionPayload,
  resolveCookieSecret,
  SESSION_PURPOSE,
  signSession,
} from "./session-core.ts";
import { findSessionUser } from "./session-user.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";

after(async () => {
  await db.$client.end();
});

const SESSION_KEY = deriveKey(resolveCookieSecret(sessionEnv), SESSION_PURPOSE);

const NOW_SECONDS = Math.floor(Date.now() / 1000);
const SESSION_RENEW_AFTER_SECONDS = 60 * 60 * 24 * 7;

const mintSessionCookie = (userId: string, sessionEpoch: number, iat = NOW_SECONDS) =>
  signSession(encodeSessionPayload(userId, iat, sessionEpoch), SESSION_KEY);

const mintLegacyCookieWithoutEpoch = (userId: string, iat = NOW_SECONDS) =>
  signSession(Buffer.from(JSON.stringify({ iat, user: userId })).toString("base64"), SESSION_KEY);

const findDbUser = async (userId: string) => await findSessionUser(db, userId);

const authenticates = async (sessionValue: string) =>
  (await authenticateSessionValue(sessionValue, findDbUser)) !== null;

const readSessionEpoch = async (userId: string) => {
  const row = await findDbUser(userId);
  assert.ok(row);

  return row.sessionEpoch;
};

const createFixture = async () => {
  const userId = randomUUID();
  await db.insert(user).values({ displayName: "Session Owner", id: userId });

  const actor = await findDbUser(userId);
  assert.ok(actor);

  const cleanup = async () => {
    await db.delete(tokenTable).where(eq(tokenTable.userId, userId));
    await db.delete(user).where(inArray(user.id, [userId]));
  };

  return {
    caller: createCaller(actor),
    cleanup,
    userId,
  };
};

const createResetToken = async (userId: string) => {
  const tokenValue = randomUUID();
  await db.insert(tokenTable).values({
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    id: randomUUID(),
    sentTo: `${userId}@example.com`,
    token: hashResetToken(tokenValue),
    type: "RESET_PASSWORD",
    updatedAt: new Date().toISOString(),
    userId,
  });

  return tokenValue;
};

test(
  "THE MASS-LOGOUT GUARD: a cookie with no `epoch` field still authenticates",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const inTheWild = mintLegacyCookieWithoutEpoch(fixture.userId);

      const [payload] = inTheWild.split(".");
      assert.equal(
        JSON.stringify(JSON.parse(Buffer.from(payload ?? "", "base64").toString("utf-8"))).includes(
          "epoch",
        ),
        false,
      );
      assert.equal(await readSessionEpoch(fixture.userId), 0);

      assert.equal(
        await authenticates(inTheWild),
        true,
        "a pre-revocation cookie MUST still authenticate — failing this logs out every user in production",
      );
    } finally {
      await fixture.cleanup();
    }
  },
);

test("a password reset revokes sessions captured beforehand", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const captured = mintSessionCookie(fixture.userId, 0);
    const legacyCaptured = mintLegacyCookieWithoutEpoch(fixture.userId);
    assert.equal(await authenticates(captured), true);
    assert.equal(await authenticates(legacyCaptured), true);

    const resetToken = await createResetToken(fixture.userId);
    await runWithoutCookieScope(
      async () =>
        await fixture.caller.auth.setPassword({
          password: "a-new-password-123",
          token: resetToken,
        }),
    );

    assert.equal(await readSessionEpoch(fixture.userId), 1);
    assert.equal(
      await authenticates(captured),
      false,
      "the attacker's captured cookie must be evicted by the reset",
    );
    assert.equal(
      await authenticates(legacyCaptured),
      false,
      "an epoch-less cookie is revoked too — it reads as epoch 0, which is now stale",
    );
  } finally {
    await fixture.cleanup();
  }
});

test("the person who reset the password stays signed in", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const resetToken = await createResetToken(fixture.userId);
    await runWithoutCookieScope(
      async () =>
        await fixture.caller.auth.setPassword({
          password: "a-new-password-123",
          token: resetToken,
        }),
    );

    const issuedByTheReset = mintSessionCookie(
      fixture.userId,
      await readSessionEpoch(fixture.userId),
    );

    assert.equal(await authenticates(issuedByTheReset), true);
  } finally {
    await fixture.cleanup();
  }
});

test("sliding renewal cannot resurrect a revoked session", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const staleCookie = mintSessionCookie(
      fixture.userId,
      0,
      NOW_SECONDS - SESSION_RENEW_AFTER_SECONDS - 1,
    );

    assert.equal(await authenticates(staleCookie), true);

    await runWithoutCookieScope(async () => await fixture.caller.auth.signOutEverywhere());
    assert.equal(await readSessionEpoch(fixture.userId), 1);

    assert.equal(
      await authenticates(staleCookie),
      false,
      "a revoked session must not renew itself back into validity",
    );

    assert.equal(await authenticates(mintSessionCookie(fixture.userId, 0)), false);
  } finally {
    await fixture.cleanup();
  }
});

test(
  "signOutEverywhere invalidates a cookie captured beforehand",
  { skip: dbSuiteSkip },
  async () => {
    const fixture = await createFixture();

    try {
      const captured = mintSessionCookie(fixture.userId, 0);
      assert.equal(await authenticates(captured), true);

      await runWithoutCookieScope(async () => await fixture.caller.auth.signOutEverywhere());

      assert.equal(await authenticates(captured), false);
      assert.equal(
        await authenticates(
          mintSessionCookie(fixture.userId, await readSessionEpoch(fixture.userId)),
        ),
        true,
      );
    } finally {
      await fixture.cleanup();
    }
  },
);

test("issuing a new reset link burns the outstanding ones", { skip: dbSuiteSkip }, async () => {
  const fixture = await createFixture();

  try {
    const firstToken = await createResetToken(fixture.userId);
    const secondToken = await createResetToken(fixture.userId);

    await runWithoutCookieScope(
      async () =>
        await fixture.caller.auth.setPassword({
          password: "a-new-password-123",
          token: secondToken,
        }),
    );

    const rows = await db
      .select({ token: tokenTable.token, usedAt: tokenTable.usedAt })
      .from(tokenTable)
      .where(eq(tokenTable.userId, fixture.userId));

    const usedAt = (resetToken: string) => {
      const row = rows.find((candidate) => candidate.token === hashResetToken(resetToken));
      assert.ok(row, "every link is stored by its digest");

      return row.usedAt;
    };

    assert.notEqual(usedAt(firstToken), null);
    assert.notEqual(usedAt(secondToken), null);

    await assert.rejects(
      fixture.caller.auth.setPassword({ password: "another-password-123", token: firstToken }),
      /Invalid or expired reset token/u,
    );
  } finally {
    await fixture.cleanup();
  }
});
