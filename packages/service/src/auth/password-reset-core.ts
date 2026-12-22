import { createHash, randomBytes } from "node:crypto";

import { deliverEmail } from "../email/email-core.ts";
import type { EmailClient } from "../email/email-core.ts";

/**
 * The pure half of the password-reset link: token, digest, URL and the email
 * sender, with the email client as a parameter so `password-reset-core.test.ts`
 * can drive a failed send without a network. `password-reset.ts` stores it.
 */

export const RESET_TOKEN_EXPIRY_HOURS = 1;

export const createResetToken = () => randomBytes(32).toString("hex");

/**
 * The Token table stores only this digest, so a read of it (a backup, a
 * dashboard) yields no working link. Unsalted SHA-256 is enough: the token is
 * 256 random bits, so there is nothing to guess.
 */
export const hashResetToken = (resetToken: string) =>
  createHash("sha256").update(resetToken).digest("hex");

/** One HTTPS link serves every client. Associated domains open the installed
    app; browsers remain the universal fallback. */
export const buildResetUrl = (appUrl: string, resetToken: string) => {
  const resetUrl = new URL("/auth/password-update", appUrl);
  resetUrl.searchParams.set("token", resetToken);

  return resetUrl.toString();
};

export interface ResetEmail {
  to: string;
  resetUrl: string;
}

/** Resolves once the email is accepted for delivery; rejects otherwise. */
export type SendResetEmail = (email: ResetEmail) => Promise<void> | void;

/**
 * Sends the link through Resend; rejects when Resend refuses it (`deliverEmail`).
 */
export const createResetEmailSender: (
  emails: EmailClient,
) => (email: ResetEmail) => Promise<void> =
  (emails) =>
  async ({ resetUrl, to }) => {
    await deliverEmail(emails, {
      html: `<p>Click the link below to reset your password. This link expires in ${RESET_TOKEN_EXPIRY_HOURS} hour.</p><p><a href="${resetUrl}">Reset password</a></p><p>If you didn't request this, you can safely ignore this email.</p>`,
      subject: "Reset your password",
      to,
    });
  };

/** The log half of the reset email: the link, written where the dev server shows it. */
export const createResetLogSender: (write: (line: string) => void) => SendResetEmail =
  (write) =>
  ({ resetUrl, to }) => {
    write(`[reset-email] not sent (no RESEND_API_KEY), logged here: to ${to}: ${resetUrl}`);
  };
