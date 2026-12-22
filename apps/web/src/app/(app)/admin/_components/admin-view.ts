export type AdminView = { tab: "reports" } | { tab: "users" } | { tab: "posts"; userId?: string };

export type AdminTab = AdminView["tab"];

export const ADMIN_TABS: { label: string; tab: AdminTab }[] = [
  { label: "Reports", tab: "reports" },
  { label: "Users", tab: "users" },
  { label: "Posts", tab: "posts" },
];

const single = (value: string | string[] | undefined) =>
  Array.isArray(value) || value === "" ? undefined : value;

/** Which panel `/admin` shows, from its search params. Anything unknown is the
    report queue. */
export const parseAdminView = (params: Record<string, string | string[] | undefined>) => {
  const tab = single(params.tab);

  if (tab === "users") {
    return { tab } satisfies AdminView;
  }

  if (tab === "posts") {
    const userId = single(params.userId);

    return (userId === undefined ? { tab } : { tab, userId }) satisfies AdminView;
  }

  return { tab: "reports" } satisfies AdminView;
};

export const adminHref = (view: AdminView) => {
  if (view.tab === "reports") {
    return "/admin" as const;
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
