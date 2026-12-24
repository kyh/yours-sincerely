import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createPushSession, getPushPrompt, pushSessionReducer } from "./push-session.ts";

const run = (...events: Parameters<typeof pushSessionReducer>[1][]) => {
  let session = createPushSession("account-a");

  for (const event of events) {
    session = pushSessionReducer(session, event);
  }

  return session;
};

const userId = "account-a";

describe("push session", () => {
  it("starts every account with nothing registered", () => {
    assert.deepEqual(createPushSession("account-a"), {
      expoPushToken: null,
      permission: null,
      registration: "idle",
      userId: "account-a",
    });
    assert.equal(createPushSession(null).userId, null);
  });

  it("registers a granted device and records its token", () => {
    const session = run(
      { permission: "granted", type: "permissionRead", userId },
      { type: "registrationStarted", userId },
      { token: "token", type: "registered", userId },
    );

    assert.equal(session.registration, "idle");
    assert.equal(session.expoPushToken, "token");
    assert.equal(getPushPrompt(session), null);
  });

  it("keeps offering a retry while a retry runs", () => {
    const failed = run(
      { permission: "granted", type: "permissionRead", userId },
      { type: "registrationStarted", userId },
      { type: "registrationFailed", userId },
    );

    assert.deepEqual(getPushPrompt(failed), { action: "retry", busy: false });

    const retrying = pushSessionReducer(failed, { type: "registrationStarted", userId });

    assert.equal(retrying.registration, "retrying");
    assert.deepEqual(getPushPrompt(retrying), { action: "retry", busy: true });
  });

  it("asks the server again after a failed attempt, even for a token it once confirmed", () => {
    const session = run(
      { token: "token", type: "registered", userId },
      { type: "registrationStarted", userId },
      { type: "registrationFailed", userId },
    );

    assert.equal(session.expoPushToken, null);
  });

  it("fails a granted device that yields no token, but not an undecided one", () => {
    assert.equal(
      run({ permission: "granted", type: "tokenUnavailable", userId }).registration,
      "failed",
    );
    assert.deepEqual(
      getPushPrompt(run({ permission: "undetermined", type: "tokenUnavailable", userId })),
      { action: "enable", busy: false },
    );
  });

  it("sends a denied device to Settings", () => {
    assert.deepEqual(getPushPrompt(run({ permission: "denied", type: "permissionRead", userId })), {
      action: "openSettings",
      busy: false,
    });
  });

  it("hides the banner until the permission is known", () => {
    assert.equal(getPushPrompt(run({ type: "registrationStarted", userId })), null);
  });

  it("clears a failure when the stored device already matches", () => {
    const session = run(
      { type: "registrationFailed", userId },
      { type: "alreadyRegistered", userId },
    );

    assert.equal(session.registration, "idle");
    assert.equal(session.permission, "granted");
  });

  it("marks a failed permission check without ending an attempt in flight", () => {
    assert.equal(
      run({ type: "registrationStarted", userId }, { type: "permissionCheckFailed", userId })
        .registration,
      "retrying",
    );
    assert.equal(run({ type: "permissionCheckFailed", userId }).registration, "failed");
  });

  it("starts over when the account changes", () => {
    const session = run(
      { permission: "granted", type: "permissionRead", userId },
      { type: "accountChanged", userId: "account-b" },
    );

    assert.deepEqual(session, createPushSession("account-b"));
    assert.equal(
      pushSessionReducer(session, { type: "accountChanged", userId: "account-b" }),
      session,
    );
  });

  it("drops a previous account's late writes after an account change", () => {
    const next = createPushSession("account-b");

    assert.equal(pushSessionReducer(next, { token: "token", type: "registered", userId }), next);
    assert.equal(
      pushSessionReducer(createPushSession(null), { type: "registrationFailed", userId })
        .registration,
      "idle",
    );
  });
});
