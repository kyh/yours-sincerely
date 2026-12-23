import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";

import { createPushDevice } from "./push-device-core.ts";
import type { RegisteredPushDevice } from "./push-token-store.ts";

const device = { cleanupCapability: "capability-a", token: "token", userId: "account-a" };

const offline = () => {
  throw new Error("Network request failed");
};

const arrive = async () => {
  await Promise.resolve();
};

const createPhoneAndServer = () => {
  let record: RegisteredPushDevice | null = null;
  let rowOwner: string | null = null;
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
        deleteRecord: async () => {
          record = null;
          await arrive();
        },
        isSignedIn: (userId) => userId === signedInUserId,
        readRecord: () => record,
        register: async () => {
          await requestTravels();
          rowOwner = signedInUserId;
          await answerTravels();
        },
        unregister: async ({ capability }) => {
          await unregisterTravels();

          if (capability === `capability-${rowOwner?.slice(-1)}`) {
            rowOwner = null;
          }
        },
        writeRecord: (next) => {
          record = next;
        },
      }),
    signOut: () => {
      signedInUserId = null;
    },
    get state() {
      return { record, rowOwner };
    },
  };
};

const released = { record: null, rowOwner: null };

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
    await assert.rejects(app.release());
    phone.signOut();
    assert.deepEqual(phone.state, { record: device, rowOwner: device.userId });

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
    assert.deepEqual(phone.state, released);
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

    assert.equal(phone.state.record, null);
  });
});
