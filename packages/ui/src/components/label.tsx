"use client";

import * as React from "react";

import { cn } from "cn";

type LabelProps = React.ComponentProps<"label"> & { htmlFor: string };

const Label = ({ className, htmlFor, ...props }: LabelProps) => (
  <label
    data-slot="label"
    htmlFor={htmlFor}
    className={cn(
      "flex items-center gap-2 text-sm leading-none font-medium select-none data-[error=true]:text-destructive group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
      className,
    )}
    {...props}
  />
);

export { Label };
