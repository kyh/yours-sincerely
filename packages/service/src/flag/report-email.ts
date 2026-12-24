import { FLAG_REASON_LABELS } from "@repo/contract/flag/flag-schema";
import type { FlagReason } from "@repo/contract/flag/flag-schema";
import type { PostStatus } from "@repo/contract/post/post-schema";

import type { EmailMessage } from "../email/email-core.ts";

export interface ReportedPost {
  id: string;
  content: string;
  createdAt: string;
  createdBy: string | null;
  userId: string;
  flagCount: number;
  status: PostStatus;
}

export interface Reporter {
  id: string;
  /** The account's address; null for an anonymous identity. */
  email: string | null;
  /** True when the report itself minted this identity: no earlier history. */
  minted: boolean;
}

export interface PostReport {
  reason?: FlagReason | undefined;
  details?: string | undefined;
  contactEmail?: string | undefined;
}

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const reporterSummary = (reporter: Reporter) => {
  if (reporter.email !== null) {
    return `account ${reporter.email}`;
  }

  return reporter.minted ? "anonymous, new identity minted by this report" : "anonymous identity";
};

/**
 * The moderation email for one report: what was said about which letter, by
 * whom, with a link to review it on `/admin` (narrowed to that letter) and the
 * letter's own link while it is showing. Everything a reader typed is escaped, and the
 * reporter's contact address becomes Reply-To so answering reaches them.
 */
export const buildReportEmail = (opts: {
  origin: string;
  post: ReportedPost;
  report: PostReport;
  reporter: Reporter;
  to: string;
}) => {
  const { origin, post, report, reporter, to } = opts;

  const reasonLabel =
    report.reason === undefined ? "No reason given" : FLAG_REASON_LABELS[report.reason];

  const postUrl = new URL(`/posts/${encodeURIComponent(post.id)}`, origin).toString();
  const authorUrl = new URL(`/profile/${encodeURIComponent(post.userId)}`, origin).toString();
  const reporterUrl = new URL(`/profile/${encodeURIComponent(reporter.id)}`, origin).toString();
  const author = post.createdBy ?? "Anonymous";

  const hidden = post.status !== "PUBLISHED";

  const reviewUrl = new URL(
    `/admin?${new URLSearchParams({ post: post.id }).toString()}`,
    origin,
  ).toString();

  const hiddenNote = `This letter is out of view for everyone but its writer, so its link won’t open. Its full text is below.`;

  const rows: [string, string][] = [
    ["Review", reviewUrl],
    ["Reason", reasonLabel],
    ["Details", report.details ?? "(none)"],
    ["Reporter contact", report.contactEmail ?? "(not given)"],
    ["Post", hidden ? `${postUrl} (out of view, won’t open)` : postUrl],
    ["Post id", post.id],
    ["Written", post.createdAt],
    ["Author", `${author} (user ${post.userId}) ${authorUrl}`],
    ["Flags counting toward hide", String(post.flagCount)],
    ["Reporter", `user ${reporter.id}, ${reporterSummary(reporter)} ${reporterUrl}`],
  ];

  const text = [
    `A letter was reported: ${reasonLabel}`,
    "",
    ...(hidden ? [hiddenNote, ""] : []),
    ...rows.map(([label, value]) => `${label}: ${value}`),
    "",
    "Letter:",
    post.content,
  ].join("\n");

  const html = [
    `<h2>A letter was reported: ${escapeHtml(reasonLabel)}</h2>`,
    "<table>",
    ...rows.map(
      ([label, value]) =>
        `<tr><th align="left" valign="top">${escapeHtml(label)}</th><td style="white-space:pre-wrap">${escapeHtml(value)}</td></tr>`,
    ),
    "</table>",
    `<p><a href="${escapeHtml(reviewUrl)}"><strong>Review it on the admin page</strong></a></p>`,
    hidden
      ? `<p><strong>${escapeHtml(hiddenNote)}</strong></p>`
      : `<p><a href="${escapeHtml(postUrl)}">Open the letter</a></p>`,
    `<blockquote style="white-space:pre-wrap">${escapeHtml(post.content)}</blockquote>`,
  ].join("\n");

  return {
    html,
    replyTo: report.contactEmail,
    subject: `Report: ${reasonLabel} (post ${post.id})`,
    text,
    to,
  } satisfies EmailMessage;
};
