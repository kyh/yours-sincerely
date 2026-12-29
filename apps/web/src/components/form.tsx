"use client";

import type { ControllerProps, FieldPath, FieldValues } from "react-hook-form";
import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Controller, FormProvider, useFormContext, useFormState } from "react-hook-form";

import { Label } from "@repo/ui/components/label";
import { cn } from "cn";

const Form = FormProvider;

interface FormFieldContextValue<
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> {
  name: TName;
}

const FormFieldContext = React.createContext<FormFieldContextValue | null>(null);

const FormField = <
  TFieldValues extends FieldValues = FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  ...props
}: ControllerProps<TFieldValues, TName>) => {
  const contextValue = React.useMemo(() => ({ name: props.name }), [props.name]);

  return (
    <FormFieldContext.Provider value={contextValue}>
      <Controller {...props} />
    </FormFieldContext.Provider>
  );
};

interface FormItemContextValue {
  id: string;
  hasDescription: boolean;
  registerDescription: () => () => void;
}

const FormItemContext = React.createContext<FormItemContextValue | null>(null);

const useFormField = () => {
  const fieldContext = React.useContext(FormFieldContext);

  if (!fieldContext) {
    throw new Error("useFormField should be used within <FormField>");
  }

  const itemContext = React.useContext(FormItemContext);

  if (!itemContext) {
    throw new Error("useFormField should be used within <FormItem>");
  }

  const { getFieldState } = useFormContext();
  const formState = useFormState({ name: fieldContext.name });
  const fieldState = getFieldState(fieldContext.name, formState);

  const { hasDescription, id, registerDescription } = itemContext;

  return {
    formDescriptionId: `${id}-form-item-description`,
    formItemId: `${id}-form-item`,
    formMessageId: `${id}-form-item-message`,
    hasDescription,
    id,
    name: fieldContext.name,
    registerDescription,
    ...fieldState,
  };
};

const FormItem = ({
  className,
  noStyles,
  joinedBelow,
  ...props
}: React.ComponentProps<"div"> & {
  /** Keeps the bottom corners square, for an item with another section under it. */
  joinedBelow?: boolean;
  noStyles?: boolean;
}) => {
  const id = React.useId();
  const [hasDescription, setHasDescription] = React.useState(false);

  const registerDescription = React.useCallback(() => {
    setHasDescription(true);

    return () => {
      setHasDescription(false);
    };
  }, []);

  const contextValue = React.useMemo(
    () => ({ hasDescription, id, registerDescription }),
    [hasDescription, id, registerDescription],
  );

  return (
    <FormItemContext.Provider value={contextValue}>
      <div
        data-slot="form-item"
        className={cn(
          noStyles === true
            ? null
            : "group outline-border focus-within:outline-primary flex flex-col gap-1.5 px-3 pt-4 pb-3 outline -outline-offset-1 first-of-type:rounded-t-md last-of-type:rounded-b-md focus-within:relative focus-within:outline focus-within:-outline-offset-1 [&>input]:focus-visible:outline-0",
          joinedBelow === true && "last-of-type:rounded-b-none",
          className,
        )}
        {...props}
      />
    </FormItemContext.Provider>
  );
};

const FormLabel = ({ ...props }: Omit<React.ComponentProps<typeof Label>, "htmlFor">) => {
  const { error, formItemId } = useFormField();

  return <Label data-slot="form-label" data-error={!!error} htmlFor={formItemId} {...props} />;
};

const FormControl = ({ ...props }: React.ComponentProps<typeof Slot>) => {
  const { error, formDescriptionId, formItemId, formMessageId, hasDescription } = useFormField();

  const describedBy = [
    ...(hasDescription ? [formDescriptionId] : []),
    ...(error ? [formMessageId] : []),
  ].join(" ");

  return (
    <Slot
      data-slot="form-control"
      id={formItemId}
      aria-describedby={describedBy || undefined}
      aria-invalid={!!error}
      {...props}
    />
  );
};

const FormDescription = ({ className, ...props }: React.ComponentProps<"p">) => {
  const { formDescriptionId, registerDescription } = useFormField();
  React.useEffect(() => registerDescription(), [registerDescription]);

  return (
    <p
      data-slot="form-description"
      id={formDescriptionId}
      className={cn("text-muted-foreground text-xs", className)}
      {...props}
    />
  );
};

const FormMessage = ({
  className,
  size = "sm",
  ...props
}: React.ComponentProps<"p"> & { size?: "sm" | "xs" }) => {
  const { error, formMessageId } = useFormField();
  const body = error ? (error.message ?? "") : props.children;

  if (body === undefined || body === null || body === "") {
    return null;
  }

  return (
    <p
      data-slot="form-message"
      id={formMessageId}
      className={cn(
        "text-destructive select-text",
        size === "xs" ? "text-xs" : "text-sm",
        className,
      )}
      {...props}
    >
      {body}
    </p>
  );
};

export { Form, FormItem, FormLabel, FormControl, FormDescription, FormMessage, FormField };
