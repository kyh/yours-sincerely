import assert from "node:assert/strict";
import { test } from "node:test";

import {
  composeSupportReply,
  FALLBACK_OPENING,
  safeOpening,
  supportWriterCore,
} from "./support-reply-core.ts";
import type {
  SupportAssessment,
  SupportDependencies,
  SupportOutcome,
} from "./support-reply-core.ts";

const fakeDeps = (overrides: Partial<SupportDependencies>) => {
  const alerts: SupportOutcome[] = [];
  const logged: string[] = [];
  const replies: string[] = [];

  const deps: SupportDependencies = {
    alert: async (outcome) => {
      alerts.push(outcome);
      await Promise.resolve();
    },
    assess: async () => await Promise.resolve(null),
    logError: (line) => {
      logged.push(line);
    },
    reply: async (content) => {
      replies.push(content);

      return await Promise.resolve(true);
    },
    ...overrides,
  };

  return { alerts, deps, logged, replies };
};

const answers = (assessment: SupportAssessment) => async () => await Promise.resolve(assessment);

test("a writer who may be at risk gets the reply, and the operator is alerted", async () => {
  const opening = "Thank you for writing. Things sound really hard right now.";
  const assess = answers({ atRisk: true, opening });
  const { alerts, deps, logged, replies } = fakeDeps({ assess });

  await supportWriterCore("a letter", deps);

  assert.deepEqual(replies, [composeSupportReply(opening)]);
  assert.deepEqual(alerts, ["replied"]);
  assert.deepEqual(logged, []);
});

test("any other letter gets nothing", async () => {
  const { alerts, deps, logged, replies } = fakeDeps({
    assess: answers({ atRisk: false, opening: "" }),
  });

  await supportWriterCore("this homework is killing me", deps);

  assert.deepEqual([replies, alerts, logged], [[], [], []]);
});

test("a letter the model declined to read alerts the operator without a reply", async () => {
  const { alerts, deps, replies } = fakeDeps({});

  await supportWriterCore("a letter", deps);

  assert.deepEqual(replies, []);
  assert.deepEqual(alerts, ["unread"]);
});

test("a skipped or failed reply still alerts the operator", async () => {
  const assess = answers({ atRisk: true, opening: "" });

  const skipped = fakeDeps({ assess, reply: async () => await Promise.resolve(false) });
  await supportWriterCore("a letter", skipped.deps);
  assert.deepEqual(skipped.alerts, ["skipped"]);

  const failed = fakeDeps({
    assess,
    reply: async () => await Promise.reject(new Error("no database")),
  });

  await supportWriterCore("a letter", failed.deps);
  assert.deepEqual(failed.alerts, ["failed"]);
  assert.match(failed.logged[0] ?? "", /reply failed: no database/u);
});

test("a failed check or alert is logged, never thrown", async () => {
  const check = fakeDeps({ assess: async () => await Promise.reject(new Error("timed out")) });
  await supportWriterCore("a letter", check.deps);
  assert.deepEqual([check.replies, check.alerts], [[], []]);
  assert.match(check.logged[0] ?? "", /timed out/u);

  const alert = fakeDeps({
    alert: async () => {
      await Promise.reject(new Error("no email"));
    },
    assess: answers({ atRisk: true, opening: "" }),
  });

  await supportWriterCore("a letter", alert.deps);
  assert.equal(alert.replies.length, 1);
  assert.match(alert.logged[0] ?? "", /no email/u);
});

test("an opening that kept to the rules is used as written, in any language", () => {
  for (const opening of [
    "Thank you for writing. Things sound really hard right now.",
    "Mabuti at naisulat mo ito. Mukhang napakahirap ng mga pinagdaraanan mo.",
  ]) {
    assert.equal(safeOpening(`  ${opening} `), opening);
  }
});

test("an opening that broke a rule is replaced by the fixed one", () => {
  for (const opening of [
    "",
    "Call 555-0199 for free help.",
    "Visit helpnow.example for help.",
    "See www helpnow",
    "I’m glad you wrote.",
    "Do you want to talk?",
    "Wanting to die is hard.",
    "Everything here is confidential.",
    "Line one\nLine two",
    "x".repeat(281),
  ]) {
    assert.equal(safeOpening(opening), FALLBACK_OPENING, opening);
  }
});

test("the reply always carries the fixed help and says it is automatic", () => {
  for (const opening of ["Thank you for writing.", "Call 555-0199"]) {
    const reply = composeSupportReply(opening);

    for (const fragment of [
      "findahelpline.com",
      "childhelplineinternational.org/helplines",
      "local emergency number",
      "This is an automatic reply",
    ]) {
      assert.ok(reply.includes(fragment), fragment);
    }

    assert.equal(reply.includes("555"), false);
  }
});
