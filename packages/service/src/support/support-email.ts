import type { EmailMessage } from "../email/email-core.ts";
import { escapeHtml } from "../email/escape-html.ts";
import type { SupportOutcome } from "./support-reply-core.ts";

const OUTCOME_LINES = {
  failed: "The automatic reply failed, so the writer has had no answer.",
  replied: "The automatic reply is posted under the letter from your account.",
  skipped:
    "No automatic reply was posted: your account answered this writer in the last day, or they blocked it.",
  unread: "The model declined to read this letter, so nothing was posted. Please read it yourself.",
} satisfies Record<SupportOutcome, string>;

/** The email that asks a person to look at a letter whose writer may be at
    risk. An automatic reply is a stopgap, not the answer. */
export const buildSupportEmail = (opts: {
  content: string;
  origin: string;
  outcome: SupportOutcome;
  postId: string;
  to: string;
}) => {
  const reviewUrl = new URL(
    `/admin?${new URLSearchParams({ post: opts.postId }).toString()}`,
    opts.origin,
  ).toString();

  const heading = "A writer may be at risk";
  const outcome = OUTCOME_LINES[opts.outcome];

  return {
    html: [
      `<h2>${heading}</h2>`,
      `<p>${escapeHtml(outcome)}</p>`,
      `<p><a href="${escapeHtml(reviewUrl)}"><strong>Open it on the admin page</strong></a></p>`,
      `<blockquote style="white-space:pre-wrap">${escapeHtml(opts.content)}</blockquote>`,
    ].join("\n"),
    subject: `${heading} (post ${opts.postId})`,
    text: [heading, "", outcome, `Review: ${reviewUrl}`, "", "Letter:", opts.content].join("\n"),
    to: opts.to,
  } satisfies EmailMessage;
};
