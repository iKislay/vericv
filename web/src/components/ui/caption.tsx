"use client";

import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type CaptionFeedback = "link";

export type CaptionProps = ComponentProps<"p"> & {
  size?: "sm" | "xs";
  onFeedback?: (event: CaptionFeedback) => void;
};

export function Caption({ size = "sm", className, onClick, onFeedback, ...props }: CaptionProps) {
  return (
    <p
      data-slot="caption"
      onClick={(event) => {
        if ((event.target as Element).closest?.("[data-slot=caption-link]")) onFeedback?.("link");
        onClick?.(event);
      }}
      className={cn(
        "text-pretty leading-relaxed text-foreground/55 [&_strong]:font-semibold [&_strong]:text-foreground",
        size === "xs" ? "text-xs" : "text-sm",
        className,
      )}
      {...props}
    />
  );
}

export function CaptionLink({ className, ...props }: ComponentProps<"a">) {
  return (
    <a
      data-slot="caption-link"
      className={cn(
        "cursor-pointer rounded-sm text-foreground/75 underline decoration-foreground/25 underline-offset-[3px] outline-hidden transition-[color,text-decoration-color] duration-200 hover:text-foreground hover:decoration-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none",
        className,
      )}
      {...props}
    />
  );
}
