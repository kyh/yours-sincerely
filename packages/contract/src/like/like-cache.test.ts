import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";

import {
  createLikeMutationHandlers,
  likeMutationKey,
  likePatch,
  patchFeedPages,
  patchPostDetail,
  settleFeedPages,
  settleLike,
  settlePostDetail,
} from "./like-cache.ts";
import type { FeedPages, LikeQueryClient, PostDetail } from "./like-cache.ts";

const post = (id: string, likeCount = 0, isLiked = false) => ({ id, isLiked, likeCount });

const feed = () =>
  ({
    pages: [{ posts: [post("a", 3), post("b", 1, true)] }, { posts: [post("a", 3), post("c")] }],
  }) satisfies FeedPages;

const detail = () =>
  ({
    post: { ...post("a", 3), comments: [post("b", 1, true), post("c")] },
  }) satisfies PostDetail;

describe("likePatch", () => {
  it("toggles the flag and moves the count by one", () => {
    assert.deepEqual(likePatch(post("a", 3), true), post("a", 4, true));
    assert.deepEqual(likePatch(post("a", 4, true), false), post("a", 3));
  });

  it("is idempotent for a state the cache already shows", () => {
    const liked = post("a", 4, true);
    assert.equal(likePatch(liked, true), liked);
  });
});

describe("patchFeedPages / patchPostDetail", () => {
  it("patches every page a post appears on and nothing else", () => {
    const patched = patchFeedPages(feed(), "a", true);
    assert.ok(patched);
    assert.deepEqual(
      patched.pages.map((page) => page.posts),
      [
        [post("a", 4, true), post("b", 1, true)],
        [post("a", 4, true), post("c")],
      ],
    );
  });

  it("patches the detail post or one of its comments", () => {
    const likedRoot = patchPostDetail(detail(), "a", true);
    assert.ok(likedRoot);
    assert.equal(likedRoot.post.likeCount, 4);
    assert.equal(likedRoot.post.isLiked, true);
    assert.deepEqual(likedRoot.post.comments, [post("b", 1, true), post("c")]);

    const unlikedComment = patchPostDetail(detail(), "b", false);
    assert.ok(unlikedComment);
    assert.equal(unlikedComment.post.likeCount, 3);
    assert.deepEqual(unlikedComment.post.comments, [post("b", 0), post("c")]);
  });

  it("leaves a detail without comments untouched apart from the post", () => {
    const patched = patchPostDetail({ post: post("a", 3) }, "a", true);
    assert.deepEqual(patched, { post: post("a", 4, true) });
  });

  it("passes empty cache slots through", () => {
    assert.equal(patchFeedPages(undefined, "a", true), undefined);
    assert.equal(patchPostDetail(undefined, "a", true), undefined);
  });
});

describe("settleLike / settleFeedPages / settlePostDetail", () => {
  it("replaces the optimistic guess with the server's numbers", () => {
    assert.deepEqual(settleLike(post("a", 4, true), post("a", 9, true)), post("a", 9, true));
    assert.deepEqual(settleLike(post("a", 4, true), post("a", 3)), post("a", 3));
  });

  it("keeps the same object when the server agrees", () => {
    const liked = post("a", 4, true);
    assert.equal(settleLike(liked, post("a", 4, true)), liked);
  });

  it("settles every copy of the post in the feed and in the detail", () => {
    const settledFeed = settleFeedPages(feed(), post("a", 7, true));
    assert.ok(settledFeed);
    assert.deepEqual(
      settledFeed.pages.map((page) => page.posts),
      [
        [post("a", 7, true), post("b", 1, true)],
        [post("a", 7, true), post("c")],
      ],
    );

    const settledComment = settlePostDetail(detail(), post("c", 2, true));
    assert.ok(settledComment);
    assert.deepEqual(settledComment.post, {
      ...post("a", 3),
      comments: [post("b", 1, true), post("c", 2, true)],
    });
  });

  it("passes empty cache slots through", () => {
    assert.equal(settleFeedPages(undefined, post("a", 1, true)), undefined);
    assert.equal(settlePostDetail(undefined, post("a", 1, true)), undefined);
  });
});

const createCacheHarness = () => {
  const feedKey: readonly unknown[] = ["post", "getFeed", { type: "infinite" }];

  const emptyFeedKey: readonly unknown[] = [
    "post",
    "getFeed",
    { input: { userId: "u" }, type: "infinite" },
  ];

  const postKey: readonly unknown[] = ["post", "getPost", { input: { postId: "a" } }];

  const entries = new Map<string, [readonly unknown[], unknown]>([
    [JSON.stringify(feedKey), [feedKey, feed()]],
    [JSON.stringify(emptyFeedKey), [emptyFeedKey, undefined]],
    [JSON.stringify(postKey), [postKey, detail()]],
  ]);

  const read = (queryKey: readonly unknown[]) => entries.get(JSON.stringify(queryKey))?.[1];
  const reads = new Map<string, { promise: Promise<void>; queryKey: readonly unknown[] }>();
  let cancelCount = 0;
  let settledCount = 0;
  const failures: string[] = [];

  const queryClient: LikeQueryClient = {
    cancelQueries: async () => {
      cancelCount += 1;

      await Promise.resolve();
    },
    getQueriesData: ({ queryKey: prefix }) =>
      [...entries.values()].filter(([queryKey]) =>
        prefix.every((part, index) => part === queryKey[index]),
      ),
    getQueryCache: () => ({
      findAll: ({ queryKey: prefix }) =>
        [...reads.values()].filter(({ queryKey }) =>
          prefix.every((part, index) => part === queryKey[index]),
        ),
    }),
    setQueryData: (queryKey, data) => {
      entries.set(JSON.stringify(queryKey), [queryKey, data]);
    },
  };

  const handlers = (postId: string, liked: boolean) =>
    createLikeMutationHandlers({
      feedKey: ["post", "getFeed"],
      liked,
      onFailed: (reason) => {
        failures.push(reason);
      },
      onSettled: () => {
        settledCount += 1;
      },
      postId,
      postKey: ["post", "getPost"],
      queryClient,
    });

  return {
    get cancelCount() {
      return cancelCount;
    },
    emptyFeedKey,
    failures,
    get feed() {
      return read(feedKey);
    },
    feedKey,
    handlers,
    get post() {
      return read(postKey);
    },
    postKey,
    startRead: (queryKey: readonly unknown[], answer: FeedPages | PostDetail) => {
      const landing = new EventTarget();
      const key = JSON.stringify(queryKey);

      const fetchAnswer = async () => {
        await once(landing, "land");
        reads.delete(key);
        entries.set(key, [queryKey, answer]);
      };

      const promise = fetchAnswer();
      reads.set(key, { promise, queryKey });

      return async () => {
        landing.dispatchEvent(new Event("land"));
        await promise;
        await Promise.resolve();
      };
    },
    get settledCount() {
      return settledCount;
    },
  };
};

describe("createLikeMutationHandlers", () => {
  it("cancels in-flight fetches, patches feed and detail, and returns a snapshot", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);

    const snapshot = await handlers.onMutate();

    assert.equal(harness.cancelCount, 2, "the feed and the detail queries");
    assert.deepEqual(snapshot, {
      feeds: [
        [harness.feedKey, feed()],
        [harness.emptyFeedKey, undefined],
      ],
      posts: [[harness.postKey, detail()]],
    });
    assert.deepEqual(harness.feed, patchFeedPages(feed(), "a", true));
    assert.deepEqual(harness.post, patchPostDetail(detail(), "a", true));
  });

  it("restores the snapshot on error and refreshes once settled", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("b", false);

    const snapshot = await handlers.onMutate();
    assert.deepEqual(harness.feed, patchFeedPages(feed(), "b", false));

    handlers.onError(new Error("offline"), { postId: "b" }, snapshot);
    assert.deepEqual(harness.feed, feed());
    assert.deepEqual(harness.post, detail());

    assert.deepEqual(harness.failures, ["failed"]);
    handlers.onSettled();
    assert.equal(harness.settledCount, 1);
  });

  it("writes the server's numbers over the optimistic patch on success", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);

    await handlers.onMutate();
    handlers.onSuccess({ post: post("a", 10, true) });

    assert.deepEqual(harness.feed, settleFeedPages(feed(), post("a", 10, true)));
    assert.deepEqual(harness.post, settlePostDetail(detail(), post("a", 10, true)));
    assert.equal(harness.settledCount, 0);
  });

  it("corrects a read the server answered before the like when it lands after it", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);

    await handlers.onMutate();
    const landPost = harness.startRead(harness.postKey, detail());
    const landFeed = harness.startRead(harness.feedKey, feed());
    handlers.onSuccess({ post: post("a", 10, true) });
    await landPost();
    await landFeed();

    assert.deepEqual(harness.post, settlePostDetail(detail(), post("a", 10, true)));
    assert.deepEqual(harness.feed, settleFeedPages(feed(), post("a", 10, true)));
  });

  it("keeps the numbers of a later read that already has the like", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);
    const newer = settlePostDetail(detail(), post("a", 11, true));
    assert.ok(newer);

    await handlers.onMutate();
    const landPost = harness.startRead(harness.postKey, newer);
    handlers.onSuccess({ post: post("a", 10, true) });
    await landPost();

    assert.deepEqual(harness.post, newer);
  });

  it("gives every like and unlike of one letter the same mutation key", () => {
    const { handlers } = createCacheHarness();

    assert.deepEqual(handlers("a", true).mutationKey, likeMutationKey("a"));
    assert.deepEqual(handlers("a", false).mutationKey, likeMutationKey("a"));
    assert.notDeepEqual(handlers("b", true).mutationKey, likeMutationKey("a"));
  });

  it("keeps the optimistic state when the server answers without the post", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);

    await handlers.onMutate();
    handlers.onSuccess({});
    handlers.onSettled();

    assert.deepEqual(harness.feed, patchFeedPages(feed(), "a", true));
    assert.deepEqual(harness.post, patchPostDetail(detail(), "a", true));
    assert.equal(harness.settledCount, 1);
  });

  it("rolls back only its own post when another like settled in between", async () => {
    const harness = createCacheHarness();
    const likeA = harness.handlers("a", true);
    const likeC = harness.handlers("c", true);

    const snapshotA = await likeA.onMutate();
    await likeC.onMutate();
    likeC.onSuccess({ post: post("c", 5, true) });
    likeA.onError(new Error("offline"), { postId: "a" }, snapshotA);

    assert.deepEqual(harness.feed, settleFeedPages(feed(), post("c", 5, true)));
    assert.deepEqual(harness.post, settlePostDetail(detail(), post("c", 5, true)));
  });

  it("reports a deleted letter as gone", async () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);
    const snapshot = await handlers.onMutate();

    handlers.onError(
      Object.assign(new Error("Post not found"), { code: "NOT_FOUND" }),
      { postId: "a" },
      snapshot,
    );

    assert.deepEqual(harness.failures, ["gone"]);
    assert.deepEqual(harness.feed, feed());
  });

  it("does nothing to the cache on error without a snapshot", () => {
    const harness = createCacheHarness();
    const handlers = harness.handlers("a", true);
    handlers.onError(new Error("offline"), { postId: "a" }, undefined);
    assert.deepEqual(harness.feed, feed());
  });
});
