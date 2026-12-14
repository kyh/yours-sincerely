import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { eq, like } from "@repo/db";
import { db } from "@repo/db/drizzle-client";
import { flag, post, rateLimit, user } from "@repo/db/drizzle-schema";
import { inSequence } from "@repo/contract/in-sequence";

import { createUserIfNotExists } from "../auth/auth-utils.ts";
import { dbSuiteSkip } from "../test-support/db-suite.test-utils.ts";
import { createCaller, runWithoutCookieScope } from "../test-support/router-caller.test-utils.ts";
import { consumeRateLimit, enforceRateLimits, RATE_LIMITS, rateLimitIpKey } from "./rate-limit.ts";

after(async () => {
  await db.$client.end();
});

const TOO_MANY = { code: "TOO_MANY_REQUESTS" };

test("IPv6 addresses in one /56 share a key; IPv4 is keyed as given", () => {
  assert.equal(rateLimitIpKey("2001:db8:aa:bb12::1"), "2001:db8:aa:bb00::/56");
  assert.equal(rateLimitIpKey("2001:db8:aa:bbff:1:2:3:4"), "2001:db8:aa:bb00::/56");
  assert.notEqual(rateLimitIpKey("2001:db8:aa:bc00::1"), rateLimitIpKey("2001:db8:aa:bb00::1"));
  assert.equal(rateLimitIpKey("::1"), "0:0:0:0::/56");
  assert.equal(rateLimitIpKey("203.0.113.7"), "203.0.113.7");
  assert.equal(rateLimitIpKey("::ffff:203.0.113.7"), "::ffff:203.0.113.7");
  assert.equal(rateLimitIpKey(undefined), undefined);
});

test(
  "a bucket counts within its window and restarts once it closes",
  { skip: dbSuiteSkip },
  async () => {
    const bucket = `test:${randomUUID()}`;
    const start = new Date("2030-01-01T00:00:00.000Z");
    const later = (seconds: number) => new Date(start.getTime() + seconds * 1000);

    try {
      assert.equal(await consumeRateLimit(db, { bucket, now: start, windowSeconds: 60 }), 1);
      assert.equal(await consumeRateLimit(db, { bucket, now: later(30), windowSeconds: 60 }), 2);
      assert.equal(await consumeRateLimit(db, { bucket, now: later(59), windowSeconds: 60 }), 3);
      assert.equal(await consumeRateLimit(db, { bucket, now: later(60), windowSeconds: 60 }), 1);
      assert.equal(await consumeRateLimit(db, { bucket, now: later(61), windowSeconds: 60 }), 2);
    } finally {
      await db.delete(rateLimit).where(eq(rateLimit.bucket, bucket));
    }
  },
);

test("concurrent attempts are each counted", { skip: dbSuiteSkip }, async () => {
  const bucket = `test:${randomUUID()}`;
  const now = new Date();

  try {
    const counts = await Promise.all(
      Array.from(
        { length: 10 },
        async () => await consumeRateLimit(db, { bucket, now, windowSeconds: 60 }),
      ),
    );

    assert.deepEqual(
      counts.toSorted((a, b) => a - b),
      Array.from({ length: 10 }, (_, index) => index + 1),
    );
  } finally {
    await db.delete(rateLimit).where(eq(rateLimit.bucket, bucket));
  }
});

test("a rule with no key is skipped", { skip: dbSuiteSkip }, async () => {
  const before = await db.$count(rateLimit, like(rateLimit.bucket, "signUpPerIp:%"));

  await enforceRateLimits(db, [{ key: undefined, name: "signUpPerIp" }]);

  assert.equal(await db.$count(rateLimit, like(rateLimit.bucket, "signUpPerIp:%")), before);
});

test(
  "sign-in is refused per account once over the limit, whatever the casing",
  { skip: dbSuiteSkip },
  async () => {
    const email = `rate-${randomUUID()}@example.com`;
    const guest = createCaller(null);

    await Promise.all(
      Array.from({ length: RATE_LIMITS.signInPerEmail.limit }, async (_, index) => {
        await assert.rejects(
          guest.auth.signInWithPassword({
            email: index % 2 === 0 ? email : email.toUpperCase(),
            password: "the-password-123",
          }),
          { code: "UNAUTHORIZED" },
        );
      }),
    );

    await assert.rejects(
      guest.auth.signInWithPassword({ email, password: "the-password-123" }),
      TOO_MANY,
    );
  },
);

test(
  "minting anonymous identities is refused per IP once over the limit",
  { skip: dbSuiteSkip },
  async () => {
    const context = { clientIp: `test-${randomUUID()}`, db, user: null };
    const displayName = `rate-${randomUUID()}`;
    const mint = async () => await createUserIfNotExists(context, displayName);

    try {
      const outcomes = await Promise.all(
        Array.from(
          { length: RATE_LIMITS.anonymousIdentityPerIp.limit },
          async () => await runWithoutCookieScope(mint),
        ),
      );

      assert.ok(outcomes.every((outcome) => outcome === "reached-cookie-write"));

      await assert.rejects(mint(), TOO_MANY);
      assert.equal(
        await db.$count(user, eq(user.displayName, displayName)),
        RATE_LIMITS.anonymousIdentityPerIp.limit,
      );
    } finally {
      await db.delete(user).where(eq(user.displayName, displayName));
    }
  },
);

test(
  "a report refused per IP is refused before it mints anyone",
  { skip: dbSuiteSkip },
  async () => {
    const clientIp = `test-${randomUUID()}`;
    const authorId = randomUUID();
    const postId = randomUUID();

    await db.insert(user).values({ displayName: "Author", id: authorId });
    await db.insert(post).values({
      content: "A letter",
      createdBy: "Author",
      id: postId,
      updatedAt: new Date().toISOString(),
      userId: authorId,
    });

    try {
      await inSequence(
        Array.from({ length: RATE_LIMITS.reportPostPerIp.limit }, (_, index) => index),
        async () => {
          await enforceRateLimits(db, [{ key: rateLimitIpKey(clientIp), name: "reportPostPerIp" }]);
        },
      );

      const before = await db.$count(user);

      await assert.rejects(
        createCaller(null, clientIp).flag.reportPost({ postId, reason: "spam" }),
        TOO_MANY,
      );

      assert.equal(await db.$count(user), before);
      assert.equal(await db.$count(flag, eq(flag.postId, postId)), 0);
    } finally {
      await db.delete(post).where(eq(post.id, postId));
      await db.delete(user).where(eq(user.id, authorId));
    }
  },
);
