import { orpc, queryClient } from "./api";

const refreshWorkspaceIdentity = async () => {
  await queryClient.invalidateQueries({ queryKey: orpc.auth.workspace.key() });
};

const refreshWorkspaceIdentityIfAnonymous = async () => {
  const workspace = queryClient.getQueryData(orpc.auth.workspace.queryKey());

  if (workspace === undefined || workspace.user === null) {
    await refreshWorkspaceIdentity();
  }
};

const refreshPostContent = async () =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.post.getFeed.key({ type: "infinite" }) }),
    queryClient.invalidateQueries({ queryKey: orpc.post.getPost.key() }),
  ]);

const refreshProfileData = async () =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.post.getPostsByUser.key() }),
    queryClient.invalidateQueries({ queryKey: orpc.user.getUser.key() }),
    queryClient.invalidateQueries({ queryKey: orpc.user.getUserStats.key() }),
  ]);

/** Retained tabs must drop the previous identity and refetch through their existing observers. */
export const afterSessionChanged = async () => {
  queryClient.getMutationCache().clear();
  queryClient.removeQueries({ queryKey: orpc.notification.key() });
  queryClient.removeQueries({ queryKey: orpc.block.listBlocks.key() });

  await queryClient.resetQueries();
};

/** The display name shows on the profile and in the workspace identity. */
export const afterProfileUpdated = async () =>
  await Promise.all([refreshProfileData(), refreshWorkspaceIdentity()]);

/**
 * The like's response already carried the post's new state, which the like
 * handlers wrote into the cache: mark it stale, don't refetch, because
 * refetching an infinite query walks every loaded page in series, one round
 * trip per page.
 */
export const afterLikeSettled = async () =>
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: orpc.post.getFeed.key({ type: "infinite" }),
      refetchType: "none",
    }),
    queryClient.invalidateQueries({ queryKey: orpc.post.getPost.key(), refetchType: "none" }),
    refreshWorkspaceIdentityIfAnonymous(),
  ]);

/** A write answered NOT_FOUND: the letter was deleted under the viewer. */
export const afterPostGone = refreshPostContent;

export const afterPostCreated = async () =>
  await Promise.all([
    refreshWorkspaceIdentityIfAnonymous(),
    refreshPostContent(),
    refreshProfileData(),
  ]);

/**
 * The letter leaves the feed and its author's profile counts change. Unlike
 * web, its own query refetches too: the permalink screen stays put and turns
 * into "This letter is gone".
 */
export const afterPostDeleted = async () =>
  await Promise.all([refreshPostContent(), refreshProfileData()]);

/** A flag can push a letter over the hide threshold. */
export const afterPostFlagged = async () =>
  await Promise.all([refreshPostContent(), refreshWorkspaceIdentityIfAnonymous()]);

/**
 * Blocking or unblocking changes both the viewer's block inventory and which
 * letters the feed is allowed to show them. Refresh both, or an unblocked author
 * stays invisible until the app is restarted.
 */
export const afterBlocksChanged = async () =>
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: orpc.block.listBlocks.key() }),
    refreshPostContent(),
    refreshWorkspaceIdentityIfAnonymous(),
  ]);

/** A reply read or received changes both the list and the tab badge. */
export const afterNotificationsChanged = async () =>
  await Promise.all([
    queryClient.invalidateQueries({
      queryKey: orpc.notification.list.key({ type: "infinite" }),
    }),
    queryClient.invalidateQueries({ queryKey: orpc.notification.unreadCount.key() }),
  ]);
