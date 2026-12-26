import assert from "node:assert/strict";
import { test } from "node:test";

import { buildSupportEmail } from "./support-email.ts";

test("the alert links the letter's review page, says what was done and escapes the letter", () => {
  const email = buildSupportEmail({
    content: "Dear <b>Sam</b>",
    origin: "https://yourssincerely.org",
    outcome: "skipped",
    postId: "post-1",
    to: "mod@example.com",
  });

  assert.equal(email.to, "mod@example.com");
  assert.ok(email.text.includes("https://yourssincerely.org/admin?post=post-1"));
  assert.ok(email.text.includes("No automatic reply was posted"));
  assert.ok(email.text.includes("Dear <b>Sam</b>"));
  assert.ok(email.html.includes("Dear &lt;b&gt;Sam&lt;/b&gt;"));
  assert.equal(email.html.includes("<b>Sam"), false);
});
