import { z } from "zod";

export const createFlagInput = z.object({
  postId: z.string(),
  /** Persisted to the `Flag.comment` column. A queue of reasonless flags is
      nearly worthless to whoever reviews them later.
      A blank reason is no reason: stored as NULL, never as `""`, and never a
      400 — refusing an abuse report over whitespace helps nobody. */
  reason: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((reason) => (reason === undefined || reason === "" ? undefined : reason)),
});

/** What a report says is wrong, in the order both report forms list them.
    Mirrors the `FlagReason` Postgres enum; `@repo/service` tests that the two match. */
export const FLAG_REASONS = [
  "harassment",
  "hate",
  "self_harm",
  "sexual",
  "personal_info",
  "spam",
  "other",
] as const;

export type FlagReason = (typeof FLAG_REASONS)[number];

export const FLAG_REASON_LABELS = {
  harassment: "Harassment or bullying",
  hate: "Hate speech",
  other: "Something else",
  personal_info: "Shares someone's private information",
  self_harm: "Self-harm or suicide",
  sexual: "Sexual content",
  spam: "Spam or scam",
} as const satisfies Record<FlagReason, string>;

export const REPORT_DETAILS_MAX = 1000;

const blankToUndefined = (value: string | undefined) =>
  value === undefined || value === "" ? undefined : value;

/** A report: a flag that says why, and is emailed to whoever moderates.
    Details are optional unless the reason is "other", which says nothing alone.
    The contact address is optional too: reporting must never need an identity. */
export const reportPostInput = z
  .object({
    contactEmail: z
      .string()
      .trim()
      .pipe(z.union([z.literal(""), z.email("Enter a valid email, or leave it blank")]))
      .optional()
      .transform(blankToUndefined),
    details: z.string().trim().max(REPORT_DETAILS_MAX).optional().transform(blankToUndefined),
    postId: z.string(),
    reason: z.enum(FLAG_REASONS, "Choose what's wrong with this letter"),
  })
  .refine((report) => report.reason !== "other" || report.details !== undefined, {
    message: "Tell us what's wrong with this letter",
    path: ["details"],
  });
