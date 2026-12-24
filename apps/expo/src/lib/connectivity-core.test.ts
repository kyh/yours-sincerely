import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";

import { createConnectivity } from "./connectivity-core.ts";

const createPhone = () => {
  const answers = new EventTarget();
  let online = false;

  const connectivity = createConnectivity((next) => {
    online = next;
  });

  return {
    ...connectivity,
    answer: () => {
      answers.dispatchEvent(new Event("answer"));
    },
    answering: (reachable: boolean) => async () => {
      await once(answers, "answer");

      return reachable;
    },
    get online() {
      return online;
    },
  };
};

describe("createConnectivity", () => {
  it("stays online when a probe sent before the reconnect fails after it", async () => {
    const phone = createPhone();

    phone.reported(false);
    const probe = phone.probed(phone.answering(false));
    phone.reported(true);
    phone.answer();

    assert.equal(await probe, true);
    assert.equal(phone.online, true);
  });

  it("stays offline when a probe fails after the network dropped again", async () => {
    const phone = createPhone();

    phone.reported(false);
    const probe = phone.probed(phone.answering(false));
    phone.reported(true);
    phone.reported(false);
    phone.answer();

    assert.equal(await probe, false);
    assert.equal(phone.online, false);
  });

  it("goes offline when a probe fails with no newer report", async () => {
    const phone = createPhone();

    phone.reported(true);
    const probe = phone.probed(phone.answering(false));
    phone.answer();

    assert.equal(await probe, false);
    assert.equal(phone.online, false);
  });

  it("goes online when the API answers, whatever the OS reports", async () => {
    const phone = createPhone();

    phone.reported(false);
    const probe = phone.probed(phone.answering(true));
    phone.reported(false);
    phone.answer();

    assert.equal(await probe, true);
    assert.equal(phone.online, true);
  });

  it("ignores the first state read once the OS has reported a change", async () => {
    const phone = createPhone();

    const firstRead = phone.stateRead(phone.answering(false));
    phone.reported(true);
    phone.answer();
    await firstRead;

    assert.equal(phone.online, true);
  });

  it("uses the first state read when nothing was reported yet", async () => {
    const phone = createPhone();

    const firstRead = phone.stateRead(phone.answering(true));
    phone.answer();
    await firstRead;

    assert.equal(phone.online, true);
  });
});
