"use client";

import { useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/ui/components/alert-dialog";
import { reportPostMailto } from "@repo/contract/site/site";
import {
  ResponsiveMenu,
  ResponsiveMenuContent,
  ResponsiveMenuItem,
  ResponsiveMenuLinkItem,
  ResponsiveMenuTrigger,
} from "@repo/ui/components/responsive-menu";
import { toast } from "@repo/ui/components/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BanIcon, FlagIcon, MoreVerticalIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react";

import type { FeedPost } from "@repo/contract";
import {
  refreshAfterPostDeleted,
  refreshBlocks,
  refreshPostContent,
} from "#/lib/query-policies.ts";
import { useIdentityScope } from "./use-identity-scope.ts";
import { useWorkspaceUser } from "#/lib/use-workspace-user.ts";
import { orpc } from "#/orpc/browser.ts";

interface Props {
  post: FeedPost;
  onDeleted?: () => void;
}

type Overlay = "menu" | "delete" | "block";

export const MoreButton = ({ post, onDeleted }: Props) => {
  const queryClient = useQueryClient();
  const user = useWorkspaceUser();
  const [overlay, setOverlay] = useState<Overlay | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const closeOverlay = (closing: Overlay) => {
    setOverlay((current) => (current === closing ? null : current));
  };

  const overlayState = (name: Overlay) => ({
    onOpenChange: (open: boolean) => {
      if (open) {
        setOverlay(name);
      } else {
        closeOverlay(name);
      }
    },
    open: overlay === name,
  });

  const deleteMutation = useMutation(
    orpc.post.deletePost.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async (_data, { postId }) => {
        closeOverlay("delete");
        toast.success("You have deleted this post");
        onDeleted?.();
        await refreshAfterPostDeleted(queryClient, postId);
      },
    }),
  );

  const identityScope = useIdentityScope();

  const createMutation = useMutation(
    orpc.flag.createFlag.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        closeOverlay("menu");
        toast.success("You have flagged this post, we will be reviewing it shortly");
        void refreshPostContent(queryClient);
      },
      scope: identityScope,
    }),
  );

  const blockMutation = useMutation(
    orpc.block.createBlock.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        closeOverlay("block");
        toast.success("You have blocked this user");
        void refreshBlocks(queryClient);
      },
      scope: identityScope,
    }),
  );

  const isPostOwner = post.userId === user?.id;

  const blockingId = post.userId;
  const blockerId = user?.id;

  const handleSubmit = (action: "delete" | "flag" | "block") => {
    if (!post.id) {
      return;
    }

    switch (action) {
      case "delete": {
        deleteMutation.mutate({
          postId: post.id,
        });

        return;
      }

      case "flag": {
        if (!user) {
          toast.error("You must be logged in to flag a post");

          return;
        }

        createMutation.mutate({
          postId: post.id,
        });

        return;
      }

      case "block": {
        if (blockerId === undefined || blockerId === "" || !blockingId) {
          toast.error("Invalid block");

          return;
        }

        blockMutation.mutate({
          blockingId,
        });

        return;
      }

      default: {
        const exhaustive: never = action;
        throw new Error(`Unknown action ${String(exhaustive)}`);
      }
    }
  };

  const confirmations = (
    <>
      <AlertDialog {...overlayState("delete")}>
        <AlertDialogContent finalFocus={triggerRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this post?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently deletes this letter and its comments. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              loading={deleteMutation.isPending}
              onClick={() => {
                handleSubmit("delete");
              }}
            >
              Delete Post
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog {...overlayState("block")}>
        <AlertDialogContent finalFocus={triggerRef}>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop seeing this writer?</AlertDialogTitle>
            <AlertDialogDescription>
              Their letters will no longer appear for you. You can unblock them in Settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              loading={blockMutation.isPending}
              onClick={() => {
                handleSubmit("block");
              }}
            >
              Block
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return (
    <>
      <ResponsiveMenu {...overlayState("menu")}>
        <ResponsiveMenuTrigger
          ref={triggerRef}
          aria-label="Post settings"
          className="hover:bg-accent size-8 cursor-pointer rounded-lg p-2 transition"
        >
          <MoreVerticalIcon aria-hidden="true" className="size-4" />
        </ResponsiveMenuTrigger>
        <ResponsiveMenuContent
          title="Post Settings"
          description="Options for this post"
          drawerListClassName="mt-4 flex flex-col font-medium *:border *:border-transparent"
        >
          <ResponsiveMenuLinkItem href={reportPostMailto(post.id)}>
            <FlagIcon aria-hidden="true" className="size-4" />
            Report Post
          </ResponsiveMenuLinkItem>
          {!!user && isPostOwner && (
            <ResponsiveMenuItem
              onClick={() => {
                setOverlay("delete");
              }}
            >
              <Trash2Icon aria-hidden="true" className="size-4" />
              Delete Post
            </ResponsiveMenuItem>
          )}
          {!!user && !isPostOwner && (
            <>
              <ResponsiveMenuItem
                closeOnClick={false}
                loading={createMutation.isPending}
                onClick={() => {
                  handleSubmit("flag");
                }}
              >
                <TriangleAlertIcon aria-hidden="true" className="size-4" />
                Mark as inappropriate
              </ResponsiveMenuItem>
              <ResponsiveMenuItem
                onClick={() => {
                  setOverlay("block");
                }}
              >
                <BanIcon aria-hidden="true" className="size-4" />
                Stop seeing content from this user
              </ResponsiveMenuItem>
            </>
          )}
        </ResponsiveMenuContent>
      </ResponsiveMenu>
      {confirmations}
    </>
  );
};
