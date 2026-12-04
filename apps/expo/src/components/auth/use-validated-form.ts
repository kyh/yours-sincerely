import { createRef, useReducer, useRef } from "react";
import type { RefObject } from "react";
import type { TextInputInstance } from "react-native";
import type { z } from "zod";

import { formReducer, getFieldErrors } from "./validated-form";

/**
 * Text fields validated by one zod schema, the way the web forms validate
 * with react-hook-form: quiet until the first submit, live after it.
 *
 * `field(name)` is the props a `FormField` takes. `submit()` returns the
 * parsed data, or focuses the first invalid field (in `initialValues` order)
 * and returns `null`.
 */
export const useValidatedForm = <Field extends string, Output>(
  schema: z.ZodType<Output>,
  initialValues: Record<Field, string>,
) => {
  const [state, dispatch] = useReducer(formReducer<Field>, {
    phase: "editing",
    values: initialValues,
  });

  const inputs = useRef<Partial<Record<Field, RefObject<TextInputInstance | null>>>>({});
  const fields = Object.keys(initialValues).filter((key): key is Field => key in initialValues);
  const parsed = schema.safeParse(state.values);

  const errors: Partial<Record<Field, string>> =
    state.phase === "submitted" && !parsed.success
      ? getFieldErrors(parsed.error.issues, fields)
      : {};

  const inputRef = (name: Field) => {
    const ref = inputs.current[name] ?? createRef<TextInputInstance>();
    inputs.current[name] = ref;

    return ref;
  };

  const focus = (name: Field) => {
    inputRef(name).current?.focus();
  };

  const submit = () => {
    dispatch({ type: "submit" });

    if (parsed.success) {
      return parsed.data;
    }

    const submitErrors = getFieldErrors(parsed.error.issues, fields);
    const invalid = fields.find((name) => submitErrors[name] !== undefined);

    if (invalid !== undefined) {
      focus(invalid);
    }

    return null;
  };

  const field = (name: Field) => ({
    error: errors[name],
    inputRef: inputRef(name),
    onChangeText: (value: string) => {
      dispatch({ field: name, type: "edit", value });
    },
    value: state.values[name],
  });

  return { field, focus, submit };
};
