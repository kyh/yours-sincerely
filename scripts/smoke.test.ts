import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { ContractClient } from "@repo/contract";
import { SESSION_COOKIE_NAME } from "@repo/contract/auth/auth-schema";
import { z } from "zod";

const BASE_URL = (
  process.env.SMOKE_URL ?? `http://localhost:${process.env.PORT ?? "3000"}`
).replace(/\/$/u, "");

const BOOT_BUDGET_MS = 90_000;
const POLL_INTERVAL_MS = 250;

const SECURITY_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

const deadline = () => AbortSignal.timeout(15_000);

const url = (path: string) => `${BASE_URL}${path}`;

const cookies = new Map<string, string>();

const rememberCookies = (response: Response) => {
  for (const setCookie of response.headers.getSetCookie()) {
    const [pair = ""] = setCookie.split(";");
    const separator = pair.indexOf("=");
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);

    if (value === "") {
      cookies.delete(name);
    } else {
      cookies.set(name, value);
    }
  }
};

const cookieHeader = () => [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");

const link = new RPCLink({
  fetch: async (request, init) => {
    const response = await fetch(request, { ...init, signal: deadline() });

    rememberCookies(response);

    return response;
  },
  headers: () => ({ cookie: cookieHeader(), origin: BASE_URL }),
  origin: BASE_URL,
  url: "/api/orpc",
});

const client: ContractClient = createORPCClient(link);

const healthStatus = async () => {
  try {
    const response = await fetch(url("/api/health"), { signal: deadline() });

    const body = z
      .object({ status: z.string().optional() })
      .catch({})
      .parse(await response.json());

    return response.ok && body.status === "ok"
      ? "ok"
      : `HTTP ${response.status} ${JSON.stringify(body)}`;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

const waitForServer = async (startedAt: number) => {
  const status = await healthStatus();

  if (status === "ok") {
    return;
  }

  if (performance.now() - startedAt > BOOT_BUDGET_MS) {
    assert.fail(
      `server never became healthy at ${BASE_URL} within ${BOOT_BUDGET_MS / 1000}s: last saw ${status}`,
    );
  }

  await sleep(POLL_INTERVAL_MS);
  await waitForServer(startedAt);
};

describe(`smoke → ${BASE_URL}`, () => {
  const stamp = Date.now();
  const content = `A smoke-test letter, written at ${stamp} to prove a write reaches the database.`;
  const email = `smoke-${stamp}@example.com`;

  let authorId = "";

  before(
    async () => {
      await waitForServer(performance.now());
    },
    { timeout: BOOT_BUDGET_MS + 30_000 },
  );

  after(async () => {
    if (cookies.has(SESSION_COOKIE_NAME)) {
      await client.user.deleteUser();
    }
  });

  test("the home page renders with the security headers", async () => {
    const response = await fetch(url("/"), { signal: deadline() });

    assert.equal(response.status, 200);

    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      assert.equal(response.headers.get(name), value, `${name} is missing or changed`);
    }
  });

  test("an anonymous letter mints a session and reaches the feed", async () => {
    const { post } = await client.post.createPost({ content });

    assert.ok(post, "post.createPost returned no row");
    assert.ok(
      cookies.has(SESSION_COOKIE_NAME),
      "the first anonymous write set no session cookie, so the author cannot own the letter",
    );

    authorId = post.userId;

    const feed = await client.post.getFeed({ userId: authorId });

    assert.deepEqual(
      feed.posts.map((row) => row.content),
      [content],
      "the letter did not come back through post.getFeed",
    );
  });

  test("signing up keeps the anonymous author and opens the protected procedures", async () => {
    const { user } = await client.auth.signUp({ email, password: `smoke-${stamp}-password` });

    assert.equal(user.id, authorId, "sign-up minted a new user instead of upgrading the author");

    const workspace = await client.auth.workspace();

    assert.equal(workspace.user?.email, email, "the session does not resolve to the new account");
    assert.deepEqual(await client.block.listBlocks(), { blocks: [] });
  });

  test("a protected procedure refuses a caller with no session", async () => {
    const response = await fetch(url("/api/orpc/block/listBlocks"), {
      body: JSON.stringify({}),
      headers: { "content-type": "application/json", origin: BASE_URL },
      method: "POST",
      signal: deadline(),
    });

    assert.equal(response.status, 401);
  });

  test("a cross-origin POST is refused before it reaches a procedure", async () => {
    const response = await fetch(url("/api/orpc/auth/workspace"), {
      body: JSON.stringify({}),
      headers: {
        "content-type": "application/json",
        cookie: cookieHeader(),
        origin: "https://attacker.example",
      },
      method: "POST",
      signal: deadline(),
    });

    assert.equal(response.status, 403);
  });
});
