import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

import { deadline, openAppSession } from "./app-session.ts";
import { appUrl } from "./env.ts";

const BASE_URL = appUrl();

const BOOT_BUDGET_MS = 90_000;
const POLL_INTERVAL_MS = 250;

const SECURITY_HEADERS = {
  "content-security-policy": "frame-ancestors 'none'",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
};

const url = (path: string) => `${BASE_URL}${path}`;

const { client, cookieHeader, deleteOwnUser, isSignedIn } = openAppSession(BASE_URL);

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

  after(deleteOwnUser);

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
      isSignedIn(),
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
