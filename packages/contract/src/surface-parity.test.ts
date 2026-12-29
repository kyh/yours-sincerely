import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { contract } from "./index.ts";
import { callsIn, parityProblems } from "./surface-parity.ts";

const everything = Object.entries(contract).flatMap(([feature, procedures]) =>
  Object.keys(procedures).map((name) => `${feature}.${name}`),
);

const without = (left: string) => everything.filter((name) => name !== left);

const NONE = { extras: {}, gaps: {} };

const REASON = "A reason long enough to read.";

describe("parityProblems", () => {
  test("says nothing of a surface that offers the whole contract", () => {
    assert.deepEqual(parityProblems(NONE, everything), []);
  });

  test("names a procedure the surface lacks, until a gap says why", () => {
    assert.deepEqual(parityProblems(NONE, without("post.createPost")), [
      "post.createPost is in the contract and not here. Add it, or give the reason in gaps.",
    ]);

    const explained = { extras: {}, gaps: { "post.createPost": REASON } };

    assert.deepEqual(parityProblems(explained, without("post.createPost")), []);
  });

  test("names what the surface does alone, until an extra says why", () => {
    const offered = [...everything, "post.archive"];

    assert.deepEqual(parityProblems(NONE, offered), [
      "post.archive is here and not in the contract. Declare a procedure for it, or give the reason in extras.",
    ]);
    assert.deepEqual(parityProblems({ extras: { "post.archive": REASON }, gaps: {} }, offered), []);
  });

  test("names an exception that no longer holds", () => {
    const stale = { extras: { "post.archive": REASON }, gaps: { "post.createPost": REASON } };

    assert.deepEqual(parityProblems(stale, everything), [
      "post.createPost is here now. Remove it from gaps.",
      "post.archive is no longer here. Remove it from extras.",
    ]);
  });

  test("names an exception that gives no reason", () => {
    const blank = { extras: {}, gaps: { "post.createPost": "todo" } };

    assert.deepEqual(parityProblems(blank, without("post.createPost")), [
      "post.createPost needs a real reason.",
    ]);
  });
});

test("callsIn finds what source code calls, and not cache keys or comments", () => {
  const source = `
    /** Like \`orpc.user.getUser.queryOptions()\`. */
    // orpc.user.getUserStats.queryOptions()
    useQuery(orpc.block.listBlocks.queryOptions());
    useInfiniteQuery(orpc.post.getFeed.infiniteOptions({ input }));
    useMutation(orpc.post.createPost.mutationOptions());
    queryClient.invalidateQueries({ queryKey: orpc.post.getPost.key() });
    await orpc.push.register.call(input);
    await caller.auth.workspace();
    await fetch("/api/health");
  `;

  assert.deepEqual(callsIn(source).toSorted(), [
    "auth.workspace",
    "block.listBlocks",
    "fetch /api/health",
    "post.createPost",
    "post.getFeed",
    "push.register",
  ]);
});
