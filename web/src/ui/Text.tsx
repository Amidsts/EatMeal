import * as React from "react";

import { type VariantProps, cva } from "class-variance-authority";

import { cn } from "@/lib/utils";

const textVariants = cva("text-foreground", {
  variants: {
    as: {
      h1: "scroll-m-20 text-4xl font-extrabold tracking-tight lg:text-5xl",
      h2: "scroll-m-20 text-3xl font-semibold tracking-tight",
      h3: "scroll-m-20 text-2xl font-semibold tracking-tight",
      h4: "scroll-m-20 text-xl font-semibold tracking-tight",
      h5: "scroll-m-20 text-lg font-semibold tracking-tight",
      h6: "scroll-m-20 text-base font-semibold tracking-tight",
      p: "text-base leading-7",
    },
  },
  defaultVariants: {
    as: "p",
  },
});

type TextTag = "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "p";

export interface TextProps
  extends React.HTMLAttributes<HTMLElement>,
    VariantProps<typeof textVariants> {
  as?: TextTag;
}

const Text = React.forwardRef<
  HTMLElement,
  TextProps
>(({ className, as, ...props }, ref) => {
  const Comp = as ?? "p";
  return (
    <Comp
      className={cn(textVariants({ as }), className)}
      ref={ref as React.Ref<HTMLHeadingElement>}
      {...props}
    />
  );
});
Text.displayName = "Text";

export { Text, textVariants };
