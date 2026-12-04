import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formReducer, getFieldErrors } from "./validated-form.ts";

describe("validated form", () => {
  const editing = { phase: "editing" as const, values: { email: "", password: "" } };

  it("edits one field and keeps the rest", () => {
    const next = formReducer(editing, { field: "email", type: "edit", value: "a@b.co" });

    assert.deepEqual(next.values, { email: "a@b.co", password: "" });
    assert.equal(next.phase, "editing");
  });

  it("stays submitted once submitted", () => {
    const submitted = formReducer(editing, { type: "submit" });

    assert.equal(submitted.phase, "submitted");
    assert.equal(formReducer(submitted, { type: "submit" }), submitted);
    assert.equal(
      formReducer(submitted, { field: "password", type: "edit", value: "x" }).phase,
      "submitted",
    );
  });

  it("keeps the first issue per field and ignores issues for other paths", () => {
    const errors = getFieldErrors(
      [
        { message: "Required", path: ["email"] },
        { message: "Too short", path: ["email"] },
        { message: "Passwords don't match", path: ["confirmPassword"] },
        { message: "Whole form", path: [] },
      ],
      ["email", "password"],
    );

    assert.deepEqual(errors, { email: "Required" });
  });
});
