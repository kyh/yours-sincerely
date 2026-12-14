"use client";

import { useState } from "react";
import type { MutationScope } from "@tanstack/react-query";

import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";

const IDENTITY_SCOPE: MutationScope = { id: "identity" };

/**
 * For the mutations the contract declares with `mintingBase`: createPost,
 * createLike, createFlag, reportPost, createBlock. Without a cookie, two in flight would each mint one,
 * the browser would keep whichever Set-Cookie lands last, and the other write
 * would belong to nobody. One shared TanStack scope runs them one at a time, so
 * every write after the first carries its cookie. Expo's lock over
 * `SESSION_PROCEDURE_PATHS` is the native half.
 *
 * Once on, it stays on while mounted: TanStack copies changed options onto a
 * pending mutation, and dropping the scope mid-flight leaves the next queued
 * mutation paused with nothing to resume it.
 */
export const useIdentityScope = () => {
  const anonymous = useWorkspaceUser() === null;
  const [scoped, setScoped] = useState(anonymous);

  if (anonymous && !scoped) {
    setScoped(true);
  }

  return scoped ? IDENTITY_SCOPE : undefined;
};
