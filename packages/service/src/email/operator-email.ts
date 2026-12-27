import { Resend } from "resend";

import { EMAIL_MODE } from "../env.ts";
import { deliverEmail } from "./email-core.ts";
import type { EmailMessage } from "./email-core.ts";

/** Sends an email to whoever runs the site. Without `RESEND_API_KEY` it is
    logged under `label` outside production and dropped in production. */
export const sendOperatorEmail = async (label: string, message: EmailMessage) => {
  if (EMAIL_MODE.kind === "resend") {
    await deliverEmail(new Resend(EMAIL_MODE.apiKey).emails, message);
  } else if (EMAIL_MODE.kind === "log") {
    console.info(`[${label}] not sent (no RESEND_API_KEY), logged here:\n${message.text ?? ""}`);
  }
};
