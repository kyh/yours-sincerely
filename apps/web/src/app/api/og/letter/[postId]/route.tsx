import { ORPCError } from "@orpc/server";

import { isLetterIndexable, letterExcerpt } from "#/lib/seo.ts";
import { renderShareCard } from "#/app/api/og/share-card.tsx";
import { publicCaller } from "#/orpc/server.tsx";

const FADED_TEXT = "The disappearing ink on this letter has faded.";
const MAX_CHARACTERS = 300;
const ONE_HOUR = 3600;

const cardText = (content: string) =>
  content.length <= MAX_CHARACTERS ? content.trim() : letterExcerpt(content, MAX_CHARACTERS);

const loadLetterText = async (postId: string) => {
  try {
    const { post } = await publicCaller.post.getPost({ postId });

    return isLetterIndexable(post) ? { content: post.content, signature: post.createdBy } : null;
  } catch (error) {
    if (error instanceof ORPCError) {
      return null;
    }

    throw error;
  }
};

/** The share card for one letter: its words in the app's letter card, signed the
    way the page signs it. Nothing about the writer beyond that pen name. */
export const GET = async (
  _request: Request,
  { params }: RouteContext<"/api/og/letter/[postId]">,
) => {
  const { postId } = await params;
  const letter = await loadLetterText(postId);

  return await renderShareCard({
    maxAge: ONE_HOUR,
    muted: !letter,
    signature: letter?.signature ?? "Anonymous",
    text: letter ? cardText(letter.content) : FADED_TEXT,
  });
};
