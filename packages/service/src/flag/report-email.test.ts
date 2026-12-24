import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FLAG_REASONS } from "@repo/contract/flag/flag-schema";
import { flagReason } from "@repo/db/drizzle-schema";

import { buildReportEmail } from "./report-email.ts";
import type { ReportedPost } from "./report-email.ts";

const post = {
  content: "Dear <b>Sam</b> & co,\nsee you at 5",
  createdAt: "2026-12-01T10:00:00.000Z",
  createdBy: "Quiet Fox",
  flagCount: 2,
  id: "post-1",
  status: "PUBLISHED",
  userId: "author-1",
} satisfies ReportedPost;

describe("report email", () => {
  it("carries the reason, details, letter, links and both identities", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post,
      report: {
        contactEmail: "me@example.com",
        details: "Names my coworker",
        reason: "personal_info",
      },
      reporter: { email: null, id: "reporter-1", minted: true },
      to: "mod@example.com",
    });

    assert.equal(email.to, "mod@example.com");
    assert.equal(email.replyTo, "me@example.com");
    assert.equal(email.subject, "Report: Shares someone's private information (post post-1)");

    for (const fragment of [
      "Names my coworker",
      "me@example.com",
      "https://yourssincerely.org/posts/post-1",
      "https://yourssincerely.org/profile/author-1",
      "https://yourssincerely.org/profile/reporter-1",
      "Quiet Fox",
      "new identity minted",
      post.content,
    ]) {
      assert.ok(email.text.includes(fragment), fragment);
    }
  });

  it("escapes everything a reader typed in the HTML body", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post,
      report: { details: `<img src=x onerror="alert(1)">`, reason: "other" },
      reporter: { email: "reader@example.com", id: "reporter-1", minted: false },
      to: "mod@example.com",
    });

    assert.doesNotMatch(email.html, /<img|<b>/u);
    assert.ok(email.html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));
    assert.ok(email.html.includes("Dear &lt;b&gt;Sam&lt;/b&gt; &amp; co"));
    assert.ok(email.text.includes("account reader@example.com"));
  });

  it("says when no reason was given", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post,
      report: {},
      reporter: { email: null, id: "reporter-1", minted: false },
      to: "mod@example.com",
    });

    assert.equal(email.subject, "Report: No reason given (post post-1)");
    assert.ok(email.text.includes("Details: (none)"));
  });

  it("has no Reply-To without a contact address", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post,
      report: { reason: "spam" },
      reporter: { email: null, id: "reporter-1", minted: false },
      to: "mod@example.com",
    });

    assert.equal(email.replyTo, undefined);
    assert.ok(email.text.includes("Reporter contact: (not given)"));
  });

  it("says the letter is out of view instead of linking to it once it is held", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post: { ...post, flagCount: 4, status: "HELD" },
      report: {},
      reporter: { email: null, id: "reporter-1", minted: false },
      to: "mod@example.com",
    });

    assert.ok(email.html.includes("out of view for everyone but its writer"));
    assert.ok(!email.html.includes("Open the letter"));
    assert.ok(email.text.includes("Review: https://yourssincerely.org/admin?post=post-1"));
    assert.ok(email.html.includes("Dear &lt;b&gt;Sam&lt;/b&gt;"));
  });

  it("links to the letter while it is still visible", () => {
    const email = buildReportEmail({
      origin: "https://yourssincerely.org",
      post: { ...post, flagCount: 3, status: "PUBLISHED" },
      report: {},
      reporter: { email: null, id: "reporter-1", minted: false },
      to: "mod@example.com",
    });

    assert.ok(email.html.includes("Open the letter"));
    assert.ok(email.html.includes('href="https://yourssincerely.org/admin?post=post-1"'));
    assert.ok(!email.text.includes("out of view"));
  });
});

it("the FlagReason enum and the contract's reasons are the same list", () => {
  assert.deepEqual(flagReason.enumValues, [...FLAG_REASONS]);
});
