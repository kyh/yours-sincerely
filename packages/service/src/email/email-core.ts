/**
 * The one way this service sends email, with the client as a parameter so a
 * `*-core.test.ts` can drive a refused send without a network. Password reset
 * and post reports both send through it.
 */

export const EMAIL_FROM = "Yours Sincerely <noreply@yourssincerely.org>";

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  replyTo?: string;
}

/** The slice of Resend's `emails` client this uses. */
export interface EmailClient {
  send: (
    message: EmailMessage & { from: string },
  ) => Promise<{ error: { message: string; name: string } | null }>;
}

/**
 * Resend never throws: a spent quota, a revoked key and an outage all come back
 * as `error`, and the SDK logs nothing in production. Throwing is what turns
 * that into a logged failure instead of a "sent" toast for an email that never
 * left.
 */
export const deliverEmail = async (emails: EmailClient, message: EmailMessage) => {
  const { error } = await emails.send({ ...message, from: EMAIL_FROM });

  if (error !== null) {
    throw new Error(`Resend ${error.name}: ${error.message}`);
  }
};

export type EmailMode =
  | { readonly kind: "resend"; readonly apiKey: string }
  | { readonly kind: "log" }
  | { readonly kind: "off" };

/**
 * Resend when a key is set. Without one, the server's log outside production,
 * so local dev and tests can follow an email, and nothing in production, where
 * a logged reset link is a live login to whoever reads the logs.
 */
export const emailModeOf = (apiKey: string | undefined, production: boolean) => {
  if (apiKey !== undefined) {
    return { apiKey, kind: "resend" } satisfies EmailMode;
  }

  return (production ? { kind: "off" } : { kind: "log" }) satisfies EmailMode;
};

/** For the boot log: what an operator must know about the mode, if anything. */
export const emailWarningOf = (mode: EmailMode) =>
  mode.kind === "off"
    ? "This deployment sends no email: RESEND_API_KEY is unset, so a password reset is refused and a post report is stored but not emailed."
    : null;
