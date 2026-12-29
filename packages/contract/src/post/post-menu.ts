export type PostMenuAction = "report" | "delete" | "block";

/**
 * What a letter's menu offers this viewer, in display order. Reporting mints
 * an anonymous identity when there is none, so it is open to everyone but the
 * author, who can delete instead. Blocking needs a session. Both clients
 * render this — do not re-derive it per platform.
 */
export const postMenuActions: (
  post: { userId: string },
  viewerId: string | undefined,
) => PostMenuAction[] = (post, viewerId) => {
  if (viewerId === undefined) {
    return ["report"];
  }

  return post.userId === viewerId ? ["delete"] : ["report", "block"];
};
