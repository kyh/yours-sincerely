import { hashKey } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { orpc } from "#/orpc/browser.ts";

const refreshWorkspaceIdentity = async (queryClient: QueryClient) => {
  await queryClient.invalidateQueries({ queryKey: orpc.auth.workspace.key() });
  queryClient.removeQueries({ queryKey: orpc.notification.key() });
};

const refreshWorkspaceIdentityIfAnonymous = async (queryClient: QueryClient) => {
  const workspace = queryClient.getQueryData(orpc.auth.workspace.queryKey());

  if (workspace === undefined || workspace.user === null) {
    await refreshWorkspaceIdentity(queryClient);
  }
};

const refreshPostContent = async (queryClient: QueryClient) =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.post.getFeed.key({ type: "infinite" }) }),
    queryClient.invalidateQueries({ queryKey: orpc.post.getPost.key() }),
  ]);

const refreshProfileData = async (queryClient: QueryClient) =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.post.getPostsByUser.key() }),
    queryClient.invalidateQueries({ queryKey: orpc.user.getUser.key() }),
    queryClient.invalidateQueries({ queryKey: orpc.user.getUserStats.key() }),
  ]);

/**
 * Sign-in, sign-up, sign-out and password reset: nearly every cached answer
 * (isLiked, block filtering, the block list, the inbox) belonged to the old
 * identity, and no query key names it. Expo uses `resetQueries`; web does not,
 * because it would put mounted suspense queries back to pending and swap the
 * page for its loading fallback. Inactive entries are dropped instead, and
 * mounted ones refetch behind the data they already show.
 */
export const afterSessionChanged = async (queryClient: QueryClient) => {
  queryClient.getMutationCache().clear();
  queryClient.removeQueries({ queryKey: orpc.notification.key() });
  queryClient.removeQueries({ queryKey: orpc.block.listBlocks.key() });
  queryClient.removeQueries({ type: "inactive" });
  await queryClient.invalidateQueries();
};

/** The display name shows on the profile and in the workspace identity. */
export const afterProfileUpdated = async (queryClient: QueryClient) =>
  await Promise.all([refreshProfileData(queryClient), refreshWorkspaceIdentity(queryClient)]);

/**
 * The like's response already carried the post's new state, which the like
 * handlers wrote into the cache: mark it stale, don't refetch, because
 * refetching an infinite query walks every loaded page in series, one round
 * trip per page.
 */
export const afterLikeSettled = async (queryClient: QueryClient) =>
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: orpc.post.getFeed.key({ type: "infinite" }),
      refetchType: "none",
    }),
    queryClient.invalidateQueries({ queryKey: orpc.post.getPost.key(), refetchType: "none" }),
    refreshWorkspaceIdentityIfAnonymous(queryClient),
  ]);

/** A write answered NOT_FOUND: the letter was deleted under the viewer. */
export const afterPostGone = refreshPostContent;

export const afterPostCreated = async (queryClient: QueryClient) =>
  await Promise.all([
    refreshWorkspaceIdentityIfAnonymous(queryClient),
    refreshPostContent(queryClient),
    refreshProfileData(queryClient),
  ]);

/**
 * The letter leaves the feed and its author's profile counts change. Its own
 * query is only marked stale: the permalink is still mounted while it
 * navigates away, and a refetch there can only answer NOT_FOUND.
 */
export const afterPostDeleted = async (queryClient: QueryClient, postId: string) => {
  const deletedPost = orpc.post.getPost.queryKey({ input: { postId } });
  const deletedPostHash = hashKey(deletedPost);
  await queryClient.cancelQueries({ exact: true, queryKey: deletedPost });
  await Promise.all([
    queryClient.invalidateQueries({ exact: true, queryKey: deletedPost, refetchType: "none" }),
    queryClient.invalidateQueries({ queryKey: orpc.post.getFeed.key({ type: "infinite" }) }),
    queryClient.invalidateQueries({
      predicate: (query) => query.queryHash !== deletedPostHash,
      queryKey: orpc.post.getPost.key(),
    }),
    refreshProfileData(queryClient),
  ]);
};

/** A flag can push a letter over the hide threshold. */
export const afterPostFlagged = async (queryClient: QueryClient) =>
  await Promise.all([
    refreshPostContent(queryClient),
    refreshWorkspaceIdentityIfAnonymous(queryClient),
  ]);

/**
 * Blocking or unblocking changes both the viewer's block inventory and which
 * letters the feed is allowed to show them. Refresh both, or an unblocked author
 * stays invisible until a hard reload.
 */
export const afterBlocksChanged = async (queryClient: QueryClient) =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.block.listBlocks.key() }),
    refreshPostContent(queryClient),
    refreshWorkspaceIdentityIfAnonymous(queryClient),
  ]);

/** Reading changes the row and the sidebar badge together. */
export const afterNotificationsChanged = async (queryClient: QueryClient) =>
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: orpc.notification.list.key({ type: "infinite" }),
    }),
    queryClient.invalidateQueries({ queryKey: orpc.notification.unreadCount.key() }),
  ]);

const refreshModeration = async (queryClient: QueryClient) => {
  await queryClient.invalidateQueries({ queryKey: orpc.admin.key() });
};

/**
 * Web only: the admin dashboard has no native screen. Restoring or hiding a
 * letter moves it between queues and in or out of the feed.
 */
export const afterModerationChanged = async (queryClient: QueryClient) =>
  await Promise.all([refreshModeration(queryClient), refreshPostContent(queryClient)]);

/** A ban can delete the writer's letters, so the feed and profiles refresh too. */
export const afterBanChanged = async (queryClient: QueryClient) =>
  await Promise.all([
    refreshModeration(queryClient),
    refreshPostContent(queryClient),
    refreshProfileData(queryClient),
  ]);

/** An admin removed someone's letter: it leaves the queue, the lists and the feed. */
export const afterPostRemoved = async (queryClient: QueryClient) =>
  await Promise.all([
    refreshModeration(queryClient),
    refreshPostContent(queryClient),
    refreshProfileData(queryClient),
  ]);
