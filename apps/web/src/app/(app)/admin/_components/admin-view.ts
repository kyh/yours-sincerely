export type AdminView =
  | { tab: "review"; postId?: string }
  | { tab: "users" }
  | { tab: "posts"; userId?: string };

export type AdminTab = AdminView["tab"];

export const ADMIN_TABS: { label: string; tab: AdminTab }[] = [
  { label: "Review", tab: "review" },
  { label: "Users", tab: "users" },
  { label: "Posts", tab: "posts" },
];

const single = (value: string | string[] | undefined) =>
  Array.isArray(value) || value === "" ? undefined : value;

/** Which panel `/admin` shows, from its search params. Anything unknown is the
    review queue; `post` narrows it to one letter, as a report email links. */
export const parseAdminView = (params: Record<string, string | string[] | undefined>) => {
  const tab = single(params.tab);

  if (tab === "users") {
    return { tab } satisfies AdminView;
  }

  if (tab === "posts") {
    const userId = single(params.userId);

    return (userId === undefined ? { tab } : { tab, userId }) satisfies AdminView;
  }

  const postId = single(params.post);

  return (postId === undefined ? { tab: "review" } : { postId, tab: "review" }) satisfies AdminView;
};

export const adminHref = (view: AdminView) => {
  if (view.tab === "review") {
    return view.postId === undefined
      ? ("/admin" as const)
      : (`/admin?${new URLSearchParams({ post: view.postId }).toString()}` as const);
  }

  const query = new URLSearchParams({ tab: view.tab });

  if (view.tab === "posts" && view.userId !== undefined) {
    query.set("userId", view.userId);
  }

  return `/admin?${query.toString()}` as const;
};

/** A comment has no page of its own: it opens on its letter's. */
export const permalinkOf = (post: { id: string; parentId: string | null }) =>
  `/posts/${post.parentId ?? post.id}` as const;
