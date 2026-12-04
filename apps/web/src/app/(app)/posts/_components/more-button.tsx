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
import { postMenuActions } from "@repo/contract/post/post-menu";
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
import { afterBlocksChanged, afterPostDeleted, afterPostFlagged } from "#/lib/query-policies.ts";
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
        await afterPostDeleted(queryClient, postId);
      },
    }),
  );

  const identityScope = useIdentityScope();

  const flagMutation = useMutation(
    orpc.flag.createFlag.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: () => {
        closeOverlay("menu");
        toast.success("You have flagged this post, we will be reviewing it shortly");
        void afterPostFlagged(queryClient);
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
        void afterBlocksChanged(queryClient);
      },
      scope: identityScope,
    }),
  );

  const actions = postMenuActions(post, user?.id);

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
                deleteMutation.mutate({ postId: post.id });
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
                blockMutation.mutate({ blockingId: post.userId });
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
          {actions.includes("delete") && (
            <ResponsiveMenuItem
              onClick={() => {
                setOverlay("delete");
              }}
            >
              <Trash2Icon aria-hidden="true" className="size-4" />
              Delete Post
            </ResponsiveMenuItem>
          )}
          {actions.includes("flag") && (
            <ResponsiveMenuItem
              closeOnClick={false}
              loading={flagMutation.isPending}
              onClick={() => {
                flagMutation.mutate({ postId: post.id });
              }}
            >
              <TriangleAlertIcon aria-hidden="true" className="size-4" />
              Mark as inappropriate
            </ResponsiveMenuItem>
          )}
          {actions.includes("block") && (
            <ResponsiveMenuItem
              onClick={() => {
                setOverlay("block");
              }}
            >
              <BanIcon aria-hidden="true" className="size-4" />
              Stop seeing content from this user
            </ResponsiveMenuItem>
          )}
        </ResponsiveMenuContent>
      </ResponsiveMenu>
      {confirmations}
    </>
  );
};
