import { createHash } from "node:crypto";
import { isIPv6 } from "node:net";

import { lt, sql } from "@repo/db";
import type { Db } from "@repo/db/drizzle-client";
import { rateLimit } from "@repo/db/drizzle-schema";
import { ORPCError } from "@orpc/server";

import { afterResponse } from "../after-response.ts";

interface RateLimitRule {
  limit: number;
  windowSeconds: number;
}

/**
 * Generous on purpose: a carrier-grade NAT puts many real people behind one IP, so the
 * per-IP rules only stop a script. Sign-in and reset are also counted per account, as
 * OWASP recommends, which an attacker rotating IPs cannot spread out.
 *
 * @see https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
 */
export const RATE_LIMITS = {
  anonymousIdentityPerIp: { limit: 60, windowSeconds: 60 * 60 },
  passwordResetPerEmail: { limit: 5, windowSeconds: 60 * 60 },
  passwordResetPerIp: { limit: 20, windowSeconds: 60 * 60 },
  reportPostPerIp: { limit: 30, windowSeconds: 60 * 60 },
  reportPostPerUser: { limit: 10, windowSeconds: 60 * 60 },
  signInPerEmail: { limit: 10, windowSeconds: 15 * 60 },
  signInPerIp: { limit: 60, windowSeconds: 15 * 60 },
  signUpPerIp: { limit: 20, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

type RateLimitName = keyof typeof RATE_LIMITS;

const RETENTION_MS = 24 * 60 * 60 * 1000;

const bucketOf = (name: RateLimitName, key: string) =>
  `${name}:${createHash("sha256").update(key).digest("base64url")}`;

/**
 * Counts one attempt against `bucket` and returns the count in its current window.
 *
 * One atomic upsert, not a read then a write: a burst of concurrent requests is the case
 * this exists for, and a check-then-set lets the burst through the gap. A window that has
 * closed restarts at 1 inside the same statement.
 */
export const consumeRateLimit = async (
  db: Pick<Db, "insert">,
  opts: { bucket: string; now: Date; windowSeconds: number },
) => {
  const now = opts.now.toISOString();
  const oldestOpenStart = new Date(opts.now.getTime() - opts.windowSeconds * 1000).toISOString();
  const windowClosed = sql`${rateLimit.windowStart} <= ${oldestOpenStart}::timestamp(3)`;

  const [row] = await db
    .insert(rateLimit)
    .values({ bucket: opts.bucket, count: 1, windowStart: now })
    .onConflictDoUpdate({
      set: {
        count: sql`case when ${windowClosed} then 1 else ${rateLimit.count} + 1 end`,
        windowStart: sql`case when ${windowClosed} then ${now}::timestamp(3) else ${rateLimit.windowStart} end`,
      },
      target: rateLimit.bucket,
    })
    .returning({ count: rateLimit.count });

  return row?.count ?? 1;
};

const pruneRateLimits = async (db: Pick<Db, "delete">, now: Date) => {
  await db
    .delete(rateLimit)
    .where(lt(rateLimit.windowStart, new Date(now.getTime() - RETENTION_MS).toISOString()));
};

/**
 * Counts the attempt against every rule whose key is known, then refuses with
 * TOO_MANY_REQUESTS if any is over its limit. A missing key skips its rule: the client IP
 * is absent outside Vercel (tests, local dev), where there is nothing to protect.
 */
export const enforceRateLimits = async (
  db: Pick<Db, "insert" | "delete">,
  checks: { key: string | undefined; name: RateLimitName }[],
  now: Date = new Date(),
) => {
  const counted = await Promise.all(
    checks.flatMap(({ key, name }) =>
      key === undefined || key === ""
        ? []
        : [
            consumeRateLimit(db, {
              bucket: bucketOf(name, key),
              now,
              windowSeconds: RATE_LIMITS[name].windowSeconds,
            }).then((count) => count > RATE_LIMITS[name].limit),
          ],
    ),
  );

  await afterResponse(async () => {
    await pruneRateLimits(db, now);
  });

  if (counted.includes(true)) {
    throw new ORPCError("TOO_MANY_REQUESTS", {
      message: "Too many attempts. Wait a few minutes, then try again.",
    });
  }
};

/**
 * Emails are compared case-insensitively here even though lookup is exact-first, so
 * case variants of one address share a bucket.
 */
export const rateLimitEmailKey = (email: string) => email.trim().toLowerCase();

const expandIPv6 = (ip: string) => {
  const [head = "", tail = ""] = ip.split("::");
  const headParts = head === "" ? [] : head.split(":");
  const tailParts = tail === "" ? [] : tail.split(":");
  const zeros = Array.from({ length: 8 - headParts.length - tailParts.length }, () => "0");

  return [...headParts, ...zeros, ...tailParts].map((part) => Number.parseInt(part, 16));
};

/**
 * One ISP subscriber holds a whole IPv6 prefix and can rotate through it, so IPv6
 * addresses share a bucket per /56 (express-rate-limit's default). IPv4, and IPv6 with an
 * embedded IPv4 tail, are keyed as given.
 *
 * @see https://express-rate-limit.mintlify.app/reference/configuration#ipv6subnet
 */
export const rateLimitIpKey = (ip: string | undefined) => {
  if (ip === undefined || !isIPv6(ip) || ip.includes(".")) {
    return ip;
  }

  const [a = 0, b = 0, c = 0, d = 0] = expandIPv6(ip);

  return `${[a, b, c, d - (d % 256)].map((part) => part.toString(16)).join(":")}::/56`;
};
