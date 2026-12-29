import * as React from "react";
import { cva } from "class-variance-authority";
import type { VariantProps } from "class-variance-authority";

import { cn } from "cn";

const cardVariants = cva("bg-card flex flex-col gap-5 overflow-hidden rounded-xl p-5 shadow-sm", {
  variants: {
    sheet: {
      "bottom-left": "lg:rounded-bl-sheet",
      "bottom-right": "lg:rounded-br-sheet",
      top: "lg:rounded-t-sheet",
    },
    tilt: {
      left: "-rotate-2",
      right: "rotate-2",
      "right-slight": "rotate-1",
    },
  },
});

export const Card = ({
  className,
  sheet,
  tilt,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) => (
  <div data-slot="card" className={cn(cardVariants({ sheet, tilt }), className)} {...props} />
);
