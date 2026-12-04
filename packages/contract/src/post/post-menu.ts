export type PostMenuAction = "report" | "delete" | "flag" | "block";

/** What a letter's menu offers this viewer, in display order. Reporting opens
    mail and needs nothing; deleting is the author's own; flagging and blocking
    need a session and someone else's letter. Both clients render this — do
    not re-derive it per platform. */
export const postMenuActions: (
  post: { userId: string },
  viewerId: string | undefined,
) => PostMenuAction[] = (post, viewerId) => {
  if (viewerId === undefined) {
    return ["report"];
  }

  return post.userId === viewerId ? ["report", "delete"] : ["report", "flag", "block"];
};
