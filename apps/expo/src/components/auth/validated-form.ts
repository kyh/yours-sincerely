/**
 * A form is `editing` until its first submit, then `submitted`: from there on
 * every field shows its error live, so fixing a field clears it as you type.
 * Errors are never stored; they are derived from the values.
 */
export interface FormState<Field extends string> {
  phase: "editing" | "submitted";
  values: Record<Field, string>;
}

export type FormEvent<Field extends string> =
  | { type: "edit"; field: Field; value: string }
  | { type: "submit" };

export const formReducer = <Field extends string>(
  state: FormState<Field>,
  event: FormEvent<Field>,
) => {
  if (event.type === "submit") {
    return state.phase === "submitted"
      ? state
      : ({ ...state, phase: "submitted" } satisfies FormState<Field>);
  }

  const values = { ...state.values };
  values[event.field] = event.value;

  return { ...state, values };
};

interface Issue {
  path: readonly PropertyKey[];
  message: string;
}

/** The first issue for each field, keyed by the field it belongs to. */
export const getFieldErrors = <Field extends string>(
  issues: readonly Issue[],
  fields: readonly Field[],
) => {
  const errors: Partial<Record<Field, string>> = {};

  for (const issue of issues) {
    const [key] = issue.path;
    const field = fields.find((name) => name === key);

    if (field !== undefined && errors[field] === undefined) {
      errors[field] = issue.message;
    }
  }

  return errors;
};
