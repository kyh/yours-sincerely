/**
 * Like bookkeeping for both clients' query caches, kept free of React so the
 * cache arithmetic is unit-testable. Each platform's `like-button.tsx` hands
 * it its query client and the feed/post-detail key prefixes. Keys are
 * `readonly unknown[]`, which is TanStack's `QueryKey`, and `LikeQueryClient`
 * is structural, so this package needs no TanStack dependency.
 */

export interface Likeable {
  id: string;
  isLiked: boolean;
  likeCount: number;
}

export interface FeedPages {
  pages: { posts: Likeable[] }[];
}

export interface PostDetail {
  post: Likeable & { comments?: Likeable[] };
}

type LikeUpdate = <T extends Likeable>(item: T) => T;

/**
 * Idempotent: a second optimistic write for the same state (double tap
 * racing the network) must not double-count.
 */
export const likePatch = <T extends Likeable>(item: T, liked: boolean) =>
  item.isLiked === liked
    ? item
    : { ...item, isLiked: liked, likeCount: item.likeCount + (liked ? 1 : -1) };

/**
 * The server's answer replaces the optimistic guess outright: its count also
 * includes everyone else's likes since the page loaded.
 */
export const settleLike = <T extends Likeable>(item: T, settled: Likeable) =>
  item.isLiked === settled.isLiked && item.likeCount === settled.likeCount
    ? item
    : { ...item, isLiked: settled.isLiked, likeCount: settled.likeCount };

const updateById = <T extends Likeable>(items: T[], postId: string, update: LikeUpdate) =>
  items.map((item) => (item.id === postId ? update(item) : item));

const updateFeedPages = <T extends FeedPages>(
  data: T | undefined,
  postId: string,
  update: LikeUpdate,
) =>
  data === undefined
    ? undefined
    : {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          posts: updateById(page.posts, postId, update),
        })),
      };

const updatePostDetail = <T extends PostDetail>(
  data: T | undefined,
  postId: string,
  update: LikeUpdate,
) => {
  if (data === undefined) {
    return data;
  }

  const post = data.post.id === postId ? update(data.post) : data.post;

  if (post.comments === undefined) {
    return { ...data, post };
  }

  return { ...data, post: { ...post, comments: updateById(post.comments, postId, update) } };
};

export const patchFeedPages = <T extends FeedPages>(
  data: T | undefined,
  postId: string,
  liked: boolean,
) => updateFeedPages(data, postId, (item) => likePatch(item, liked));

export const patchPostDetail = <T extends PostDetail>(
  data: T | undefined,
  postId: string,
  liked: boolean,
) => updatePostDetail(data, postId, (item) => likePatch(item, liked));

export const settleFeedPages = <T extends FeedPages>(data: T | undefined, settled: Likeable) =>
  updateFeedPages(data, settled.id, (item) => settleLike(item, settled));

export const settlePostDetail = <T extends PostDetail>(data: T | undefined, settled: Likeable) =>
  updatePostDetail(data, settled.id, (item) => settleLike(item, settled));

type QueryKey = readonly unknown[];

/**
 * Names every like and unlike of one letter. A letter can be on screen twice,
 * each copy with its own button, so a button is disabled while any mutation
 * with this key is pending: two in flight can answer out of order.
 */
export const likeMutationKey = (postId: string) => ["like", postId] as const;

type CacheEntries = [QueryKey, unknown][];

interface LikeSnapshot {
  feeds: CacheEntries;
  posts: CacheEntries;
}

/**
 * The slice of TanStack's `QueryClient` the handlers touch. The real client
 * satisfies it as it is; tests pass an in-memory map.
 */
export interface LikeQueryClient {
  cancelQueries: (filters: { queryKey: QueryKey }) => Promise<void>;
  getQueriesData: (filters: { queryKey: QueryKey }) => CacheEntries;
  getQueryCache: () => {
    findAll: (filters: { fetchStatus: "fetching"; queryKey: QueryKey }) => {
      promise: Promise<unknown> | undefined;
      queryKey: QueryKey;
    }[];
  };
  setQueryData: (queryKey: QueryKey, data: FeedPages | PostDetail | undefined) => void;
}

interface LikeMutationOptions {
  queryClient: LikeQueryClient;
  /** Prefix of every cached feed (infinite) query. */
  feedKey: QueryKey;
  /** Prefix of every cached post-detail query. */
  postKey: QueryKey;
  postId: string;
  liked: boolean;
  /** Fire and forget: whatever it returns, the mutation must not wait on it. */
  onSettled: () => void;
  /**
   * Called after the rollback. `gone` when the server answered NOT_FOUND:
   * the letter was deleted, and retrying cannot help.
   */
  onFailed: (reason: "gone" | "failed") => void;
}

const isFeedPages = (data: unknown): data is FeedPages =>
  typeof data === "object" && data !== null && "pages" in data && Array.isArray(data.pages);

const isPostDetail = (data: unknown): data is PostDetail =>
  typeof data === "object" && data !== null && "post" in data && typeof data.post === "object";

const isNotFound = (error: Error) => "code" in error && error.code === "NOT_FOUND";

const likeableBefore = (snapshot: LikeSnapshot, postId: string) =>
  [
    ...snapshot.feeds.flatMap(([, data]) =>
      isFeedPages(data) ? data.pages.flatMap((page) => page.posts) : [],
    ),
    ...snapshot.posts.flatMap(([, data]) =>
      isPostDetail(data) ? [data.post, ...(data.post.comments ?? [])] : [],
    ),
  ].find((item) => item.id === postId);

/**
 * Optimistically toggles a like across every cached feed page and post
 * detail (so remounted rows and the detail screen agree), puts this post back
 * on error, and writes the server's own numbers on success. A read still in
 * flight at that point may have been answered before the like, so once it lands
 * this post is corrected in it, unless it agrees: its count is then the newer
 * one. A read that rejects was cancelled or failed and wrote nothing. Nothing here
 * refetches: an active infinite query refetches every loaded page in series,
 * one round trip each, which is the cost this exists to avoid. Spread the
 * result into `mutationOptions`.
 */
export const createLikeMutationHandlers = ({
  queryClient,
  feedKey,
  postKey,
  postId,
  liked,
  onSettled,
  onFailed,
}: LikeMutationOptions) => {
  const everywhere = { feedKey, postKey };

  const rewrite = (
    keys: typeof everywhere,
    patchFeed: (data: FeedPages) => FeedPages | undefined,
    patchPost: (data: PostDetail) => PostDetail | undefined,
  ) => {
    const feeds = queryClient.getQueriesData({ queryKey: keys.feedKey });
    const posts = queryClient.getQueriesData({ queryKey: keys.postKey });

    for (const [queryKey, data] of feeds) {
      if (isFeedPages(data)) {
        queryClient.setQueryData(queryKey, patchFeed(data));
      }
    }

    for (const [queryKey, data] of posts) {
      if (isPostDetail(data)) {
        queryClient.setQueryData(queryKey, patchPost(data));
      }
    }

    return { feeds, posts };
  };

  const settle = (settled: Likeable) =>
    rewrite(
      everywhere,
      (data) => settleFeedPages(data, settled),
      (data) => settlePostDetail(data, settled),
    );

  const correctOlderReads = async (settled: Likeable) => {
    const correct: LikeUpdate = (item) =>
      item.isLiked === settled.isLiked ? item : settleLike(item, settled);

    const reads = [feedKey, postKey].flatMap((queryKey) =>
      queryClient.getQueryCache().findAll({ fetchStatus: "fetching", queryKey }),
    );

    await Promise.allSettled(
      reads.map(async ({ promise, queryKey }) => {
        await promise;

        rewrite(
          { feedKey: queryKey, postKey: queryKey },
          (data) => updateFeedPages(data, postId, correct),
          (data) => updatePostDetail(data, postId, correct),
        );
      }),
    );
  };

  return {
    mutationKey: likeMutationKey(postId),
    onError: (error: Error, _variables: { postId: string }, snapshot: LikeSnapshot | undefined) => {
      const previous = snapshot === undefined ? undefined : likeableBefore(snapshot, postId);

      if (previous !== undefined) {
        settle(previous);
      }

      onFailed(isNotFound(error) ? "gone" : "failed");
    },
    onMutate: async () => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: feedKey }),
        queryClient.cancelQueries({ queryKey: postKey }),
      ]);

      return rewrite(
        everywhere,
        (data) => patchFeedPages(data, postId, liked),
        (data) => patchPostDetail(data, postId, liked),
      );
    },
    onSettled,
    onSuccess: (result: { post?: Likeable }) => {
      if (result.post !== undefined) {
        settle(result.post);
        void correctOlderReads(result.post);
      }
    },
  };
};
