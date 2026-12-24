import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";

import { createPushDevice } from "./push-device-core.ts";
import type { RegisteredPushDevice } from "./push-token-store.ts";

const deviceOf = (userId: string) => ({
  cleanupCapability: `capability-of-${userId}`,
  token: "token",
  userId,
});

const device = deviceOf("account-a");
const nextDevice = deviceOf("account-b");

const offline = () => {
  throw new Error("Network request failed");
};

const arrive = async () => {
  await Promise.resolve();
};

const createPhoneAndServer = () => {
  let records: RegisteredPushDevice[] = [];
  const rows = new Map<string, string>();
  let signedInUserId: string | null = device.userId;

  return {
    launch: ({
      answerTravels = arrive,
      requestTravels = arrive,
      unregisterTravels = arrive,
    }: {
      answerTravels?: () => Promise<void>;
      requestTravels?: () => Promise<void>;
      unregisterTravels?: () => Promise<void>;
    } = {}) =>
      createPushDevice({
        readRecords: () => records,
        register: async ({ capability, token }) => {
          await requestTravels();

          if (signedInUserId === null || capability !== `capability-of-${signedInUserId}`) {
            throw new Error("Forbidden");
          }

          rows.set(token, signedInUserId);
          await answerTravels();
        },
        unregister: async ({ capability, token }) => {
          await unregisterTravels();

          if (capability === `capability-of-${rows.get(token)}`) {
            rows.delete(token);
          }
        },
        writeRecords: (next) => {
          records = next;
        },
      }),
    signIn: (userId: string) => {
      signedInUserId = userId;
    },
    signOut: () => {
      signedInUserId = null;
    },
    get state() {
      return { records, rows: Object.fromEntries(rows) };
    },
  };
};

const released = { records: [], rows: {} };

const holdable = () => {
  const events = new EventTarget();
  const letThrough = once(events, "letThrough");

  return {
    letThrough: () => {
      events.dispatchEvent(new Event("letThrough"));
    },
    travels: async () => {
      await letThrough;
    },
  };
};

describe("push device", () => {
  it("releases a phone whose registration reaches the server after the sign-out asked", async () => {
    const phone = createPhoneAndServer();
    const request = holdable();
    const app = phone.launch({ requestTravels: request.travels });

    const registering = app.register("ios", device);
    const releasing = app.release();
    request.letThrough();
    await Promise.all([registering, releasing]);

    assert.deepEqual(phone.state, released);
  });

  it("releases a phone whose registration answer is late", async () => {
    const phone = createPhoneAndServer();
    const answer = holdable();
    const app = phone.launch({ answerTravels: answer.travels });

    const registering = app.register("ios", device);
    const releasing = app.release();
    answer.letThrough();
    await Promise.all([registering, releasing]);

    assert.deepEqual(phone.state, released);
  });

  it("releases a phone whose registration answer was lost", async () => {
    const phone = createPhoneAndServer();
    const app = phone.launch({ answerTravels: offline });

    await assert.rejects(app.register("ios", device));
    await app.release();

    assert.deepEqual(phone.state, released);
  });

  it("releases on the next launch after a lost answer and an offline sign-out", async () => {
    const phone = createPhoneAndServer();
    const app = phone.launch({ answerTravels: offline, unregisterTravels: offline });

    await assert.rejects(app.register("ios", device));
    assert.equal(await app.release(), false);
    phone.signOut();
    assert.deepEqual(phone.state, { records: [device], rows: { token: device.userId } });

    await phone.launch().release();
    assert.deepEqual(phone.state, released);
  });

  it("releases on the next launch when the app was killed before the answer", async () => {
    const phone = createPhoneAndServer();
    const registered = holdable();

    void phone
      .launch({
        answerTravels: async () => {
          registered.letThrough();
          await holdable().travels();
        },
      })
      .register("ios", device);
    await registered.travels();
    phone.signOut();

    await phone.launch().release();
    assert.deepEqual(phone.state, released);
  });

  it("does not register an account that signed out while the token was being fetched", async () => {
    const phone = createPhoneAndServer();
    phone.signOut();

    await assert.rejects(phone.launch().register("ios", device));
    assert.deepEqual(phone.state.rows, {});

    await phone.launch().release();
    assert.deepEqual(phone.state, released);
  });

  it("registers no account when the next one signs in while the request is queued", async () => {
    const phone = createPhoneAndServer();
    const request = holdable();
    const app = phone.launch({ requestTravels: request.travels });

    const registering = assert.rejects(app.register("ios", device));
    phone.signIn(nextDevice.userId);
    request.letThrough();
    await registering;
    assert.deepEqual(phone.state.rows, {});

    await app.release();
    assert.deepEqual(phone.state, released);
  });

  it("registers the next account while the previous one cannot be released", async () => {
    const phone = createPhoneAndServer();
    await phone.launch().register("ios", device);
    phone.signIn(nextDevice.userId);

    const app = phone.launch({ unregisterTravels: offline });
    assert.equal(await app.release({ except: nextDevice.userId }), false);
    await app.register("ios", nextDevice);

    assert.deepEqual(phone.state, {
      records: [nextDevice],
      rows: { token: nextDevice.userId },
    });
  });

  for (const [lost, travels] of [
    ["request", { requestTravels: offline }],
    ["answer", { answerTravels: offline }],
  ] as const) {
    it(`releases whichever account holds the row after a takeover whose ${lost} was lost`, async () => {
      const phone = createPhoneAndServer();
      await phone.launch().register("ios", device);
      phone.signIn(nextDevice.userId);
      await assert.rejects(phone.launch(travels).register("ios", nextDevice));

      await phone.launch().release();
      assert.deepEqual(phone.state, released);
    });
  }

  it("keeps the account that stays when it releases the others", async () => {
    const phone = createPhoneAndServer();
    const old = { ...device, token: "old-token" };
    await phone.launch().register("ios", old);
    phone.signIn(nextDevice.userId);
    await phone.launch().register("ios", nextDevice);
    assert.deepEqual(phone.state.records, [old, nextDevice]);

    await phone.launch().release({ except: nextDevice.userId });
    assert.deepEqual(phone.state, {
      records: [nextDevice],
      rows: { token: nextDevice.userId },
    });
  });

  it("drops a record whose capability the server refuses", async () => {
    const phone = createPhoneAndServer();
    await phone.launch().register("ios", device);

    await phone
      .launch({
        unregisterTravels: () => {
          throw Object.assign(new Error("Unauthorized"), { code: "UNAUTHORIZED" });
        },
      })
      .release();

    assert.deepEqual(phone.state.records, []);
  });
});
