import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { deliverEmail, EMAIL_FROM, emailModeOf, emailWarningOf } from "./email-core.ts";
import type { EmailClient } from "./email-core.ts";

type SentMessage = Parameters<EmailClient["send"]>[0];

const recordingClient = (failure: { message: string; name: string } | null = null) => {
  const sent: SentMessage[] = [];

  const emails: EmailClient = {
    send: async (message) => {
      sent.push(message);

      return await Promise.resolve({ error: failure });
    },
  };

  return { emails, sent };
};

describe("deliverEmail", () => {
  it("sends from the site's address", async () => {
    const { emails, sent } = recordingClient();

    await deliverEmail(emails, { html: "<p>hi</p>", subject: "Hi", to: "a@b.test" });

    assert.deepEqual(sent, [
      { from: EMAIL_FROM, html: "<p>hi</p>", subject: "Hi", to: "a@b.test" },
    ]);
  });

  it("rejects when Resend refuses the email", async () => {
    const { emails } = recordingClient({
      message: "You have reached your daily email sending quota.",
      name: "daily_quota_exceeded",
    });

    await assert.rejects(
      deliverEmail(emails, { html: "", subject: "Hi", to: "a@b.test" }),
      /Resend daily_quota_exceeded: You have reached your daily email sending quota\./u,
    );
  });
});

describe("email mode", () => {
  it("sends through Resend whenever a key is set, production or not", () => {
    assert.deepEqual(emailModeOf("re_test", true), { apiKey: "re_test", kind: "resend" });
    assert.deepEqual(emailModeOf("re_test", false), { apiKey: "re_test", kind: "resend" });
    assert.equal(emailWarningOf(emailModeOf("re_test", true)), null);
  });

  it("logs outside production without a key", () => {
    const mode = emailModeOf(undefined, false);

    assert.deepEqual(mode, { kind: "log" });
    assert.equal(emailWarningOf(mode), null);
  });

  it("is off in production without a key, and boot warns that no email goes out", () => {
    const mode = emailModeOf(undefined, true);

    assert.deepEqual(mode, { kind: "off" });
    assert.match(emailWarningOf(mode) ?? "", /sends no email/u);
  });
});
