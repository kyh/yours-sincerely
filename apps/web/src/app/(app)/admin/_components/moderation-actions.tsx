"use client";

import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/ui/components/alert-dialog";
import { Button } from "@repo/ui/components/button";
import { toast } from "@repo/ui/components/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BanIcon, CheckIcon, EyeOffIcon, Trash2Icon, UndoIcon } from "lucide-react";

import { afterBanChanged, afterModerationChanged, afterPostRemoved } from "#/lib/query-policies.ts";
import { orpc } from "#/orpc/browser.ts";

export const DeletePostButton = ({ postId }: { postId: string }) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const remove = useMutation(
    orpc.admin.deletePost.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        setOpen(false);
        toast.success("Letter deleted");
        await afterPostRemoved(queryClient);
      },
    }),
  );

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button size="sm" variant="destructive" />}>
        <Trash2Icon data-icon="inline-start" aria-hidden="true" />
        Delete
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this letter?</AlertDialogTitle>
          <AlertDialogDescription>
            It is removed for everyone, with its comments, likes and reports. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            loading={remove.isPending}
            onClick={() => {
              remove.mutate({ postId });
            }}
          >
            Delete letter
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

interface BanProps {
  displayName: string;
  userId: string;
}

const BanUserButton = ({ displayName, userId }: BanProps) => {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const ban = useMutation(
    orpc.admin.banUser.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async ({ deletedPostCount }) => {
        setOpen(false);
        toast.success(
          deletedPostCount > 0
            ? `${displayName} is banned and ${deletedPostCount} of their posts were deleted`
            : `${displayName} is banned`,
        );
        await afterBanChanged(queryClient);
      },
    }),
  );

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button size="sm" variant="destructive" />}>
        <BanIcon data-icon="inline-start" aria-hidden="true" />
        Ban
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Ban {displayName}?</AlertDialogTitle>
          <AlertDialogDescription>
            They can still read, but can&apos;t write, comment, like, report or sign in. You can
            unban them later. Deleting their letters cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            type="button"
            variant="destructive"
            disabled={ban.isPending}
            loading={ban.isPending && ban.variables?.deletePosts === true}
            onClick={() => {
              ban.mutate({ deletePosts: true, userId });
            }}
          >
            Ban and delete letters
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={ban.isPending}
            loading={ban.isPending && ban.variables?.deletePosts !== true}
            onClick={() => {
              ban.mutate({ deletePosts: false, userId });
            }}
          >
            Ban
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const UnbanUserButton = ({ displayName, userId }: BanProps) => {
  const queryClient = useQueryClient();

  const unban = useMutation(
    orpc.admin.unbanUser.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        toast.success(`${displayName} is no longer banned`);
        await afterBanChanged(queryClient);
      },
    }),
  );

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      loading={unban.isPending}
      onClick={() => {
        unban.mutate({ userId });
      }}
    >
      <UndoIcon data-icon="inline-start" aria-hidden="true" />
      Unban
    </Button>
  );
};

/** Ban or unban, by the writer's current state. Admins can't be banned. */
export const BanToggle = ({
  disabled,
  isAdmin = false,
  ...props
}: BanProps & { disabled: boolean; isAdmin?: boolean }) => {
  if (isAdmin) {
    return null;
  }

  return disabled ? <UnbanUserButton {...props} /> : <BanUserButton {...props} />;
};

/**
 * Publishes a held or hidden letter for everyone and clears its reports, so
 * the same reports can't hold it again.
 */
export const RestorePostButton = ({ postId }: { postId: string }) => {
  const queryClient = useQueryClient();

  const restore = useMutation(
    orpc.admin.restorePost.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        toast.success("Letter restored");
        await afterModerationChanged(queryClient);
      },
    }),
  );

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      loading={restore.isPending}
      onClick={() => {
        restore.mutate({ postId });
      }}
    >
      <CheckIcon data-icon="inline-start" aria-hidden="true" />
      Restore
    </Button>
  );
};

/**
 * Clears the reports on a letter that is still showing. Refused if it was
 * held or hidden, or reported again, since the queue loaded, which refreshes
 * the queue.
 */
export const DismissReportsButton = ({
  postId,
  reportsSeenAt,
}: {
  postId: string;
  reportsSeenAt: string;
}) => {
  const queryClient = useQueryClient();

  const dismiss = useMutation(
    orpc.admin.dismissReports.mutationOptions({
      onError: async (error) => {
        toast.error(error.message);
        await afterModerationChanged(queryClient);
      },
      onSuccess: async () => {
        toast.success("Reports dismissed");
        await afterModerationChanged(queryClient);
      },
    }),
  );

  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      loading={dismiss.isPending}
      onClick={() => {
        dismiss.mutate({ postId, reportsSeenAt });
      }}
    >
      <CheckIcon data-icon="inline-start" aria-hidden="true" />
      Dismiss reports
    </Button>
  );
};

/**
 * Keeps a letter out of view for everyone but its writer, and closes its
 * reports.
 */
export const HidePostButton = ({ postId }: { postId: string }) => {
  const queryClient = useQueryClient();

  const hide = useMutation(
    orpc.admin.hidePost.mutationOptions({
      onError: (error) => toast.error(error.message),
      onSuccess: async () => {
        toast.success("Letter hidden");
        await afterModerationChanged(queryClient);
      },
    }),
  );

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      loading={hide.isPending}
      onClick={() => {
        hide.mutate({ postId });
      }}
    >
      <EyeOffIcon data-icon="inline-start" aria-hidden="true" />
      Keep hidden
    </Button>
  );
};

interface PagerProps {
  hasMore: boolean;
  onPageChange: (page: number) => void;
  page: number;
}

export const Pager = ({ hasMore, onPageChange, page }: PagerProps) => {
  if (page === 0 && !hasMore) {
    return null;
  }

  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={page === 0}
        onClick={() => {
          onPageChange(page - 1);
        }}
      >
        Previous
      </Button>
      <span className="text-muted-foreground text-sm">Page {page + 1}</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={!hasMore}
        onClick={() => {
          onPageChange(page + 1);
        }}
      >
        Next
      </Button>
    </nav>
  );
};
