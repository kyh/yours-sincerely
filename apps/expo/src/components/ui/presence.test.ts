import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { presenceReducer } from "./presence.ts";

const sync = (open: boolean, animate = true) => ({ animate, open, type: "sync" as const });

describe("presence", () => {
  it("opens from any phase", () => {
    assert.equal(presenceReducer("closed", sync(true)), "open");
    assert.equal(presenceReducer("closing", sync(true)), "open");
  });

  it("stays mounted through the exit animation, then unmounts", () => {
    const closing = presenceReducer("open", sync(false));

    assert.equal(closing, "closing");
    assert.equal(presenceReducer(closing, sync(false)), "closing");
    assert.equal(presenceReducer(closing, { type: "exited" }), "closed");
  });

  it("skips the exit animation under Reduce Motion, even one already running", () => {
    assert.equal(presenceReducer("open", sync(false, false)), "closed");
    assert.equal(presenceReducer("closing", sync(false, false)), "closed");
  });

  it("ignores a late exit from an animation the user interrupted", () => {
    assert.equal(presenceReducer("open", { type: "exited" }), "open");
    assert.equal(presenceReducer("closed", sync(false)), "closed");
  });
});
