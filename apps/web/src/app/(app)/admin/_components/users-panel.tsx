"use client";

import { useState } from "react";
import Link from "next/link";
import { resolveDisplayName } from "@repo/contract/user/user-display";
import { Button, buttonVariants } from "@repo/ui/components/button";
import { Input } from "@repo/ui/components/input";
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { ProfileAvatar } from "#/components/profile-avatar.tsx";
import { getAvatarUrl } from "#/lib/avatars.ts";
import { orpc } from "#/orpc/browser.ts";
import { Ago, BannedBadge } from "./admin-post.tsx";
import { adminHref } from "./admin-view.ts";
import { BanToggle, Pager } from "./moderation-actions.tsx";

interface UsersView {
  bannedOnly: boolean;
  page: number;
  query: string;
}

const usersQuery = (view: UsersView) =>
  orpc.admin.listUsers.queryOptions({ input: view, placeholderData: keepPreviousData });

export const UsersPanel = () => {
  const [view, setView] = useState<UsersView>({ bannedOnly: false, page: 0, query: "" });
  const { data, isPending, isError } = useQuery(usersQuery(view));

  return (
    <section aria-label="Users" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label="Search users"
          placeholder="Name, email or id"
          className="max-w-xs flex-1"
          defaultValue={view.query}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              setView({ ...view, page: 0, query: event.currentTarget.value });
            }
          }}
          onBlur={(event) => {
            if (event.currentTarget.value !== view.query) {
              setView({ ...view, page: 0, query: event.currentTarget.value });
            }
          }}
        />
        <Button
          type="button"
          size="sm"
          variant={view.bannedOnly ? "secondary" : "ghost"}
          aria-pressed={view.bannedOnly}
          onClick={() => {
            setView({ ...view, bannedOnly: !view.bannedOnly, page: 0 });
          }}
        >
          Banned only
        </Button>
      </div>
      {isPending && <p className="text-muted-foreground text-sm">Loading…</p>}
      {isError && <p className="text-destructive text-sm">Could not load users.</p>}
      {data?.users.length === 0 && <p className="text-muted-foreground text-sm">No users match.</p>}
      <ul className="divide-border divide-y">
        {data?.users.map((row) => {
          const displayName = resolveDisplayName(row.displayName);

          return (
            <li key={row.id} className="flex flex-wrap items-center gap-3 py-3">
              <ProfileAvatar displayName={displayName} src={getAvatarUrl(displayName)} alt="" />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 select-text">
                <span className="flex items-center gap-2 truncate text-sm font-medium">
                  {displayName}
                  {row.isAdmin && (
                    <span className="bg-secondary rounded-full px-2 py-0.5 text-xs">Admin</span>
                  )}
                  {row.disabled && <BannedBadge />}
                </span>
                <span className="text-muted-foreground truncate text-xs">
                  {row.email ?? "Anonymous"} · joined <Ago date={row.createdAt} /> · {row.postCount}{" "}
                  posts
                </span>
              </div>
              <Link
                href={adminHref({ tab: "posts", userId: row.id })}
                className={buttonVariants({ size: "sm", variant: "ghost" })}
              >
                Posts
              </Link>
              <BanToggle
                displayName={displayName}
                disabled={row.disabled}
                isAdmin={row.isAdmin}
                userId={row.id}
              />
            </li>
          );
        })}
      </ul>
      {data && (
        <Pager
          page={view.page}
          hasMore={data.hasMore}
          onPageChange={(page) => {
            setView({ ...view, page });
          }}
        />
      )}
    </section>
  );
};
