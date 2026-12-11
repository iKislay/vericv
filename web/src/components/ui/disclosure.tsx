"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export type DisclosureFeedback = "open" | "close";

export type DisclosureProps = Omit<ComponentProps<"div">, "title"> & {
  title: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  defaultOpen?: boolean;
  onFeedback?: (event: DisclosureFeedback) => void;
};

export function Disclosure({ title, icon, action, defaultOpen = true, className, children, onFeedback, ...props }: DisclosureProps) {
  const [open, setOpen] = useState(defaultOpen);
  const reduce = useReducedMotion();
  const id = useId();

  return (
    <div data-slot="disclosure" className={cn("flex w-full flex-col", className)} {...props}>
      <div className="flex items-center gap-1 pr-2">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => {
            onFeedback?.(open ? "close" : "open");
            setOpen(!open);
          }}
          className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-xs font-medium text-foreground/50 outline-hidden hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand [&_svg]:size-4 [&_svg]:shrink-0"
        >
          <ChevronDown className={cn("transition-transform duration-200 motion-reduce:transition-none", !open && "-rotate-90")} />
          {icon}
          <span className="min-w-0 flex-1 truncate">{title}</span>
        </button>
        {action}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={id}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", bounce: 0, duration: 0.3 }}
            // a folder with its own icon holds things inside it, so they sit indented
            className={cn("overflow-hidden", icon && "pl-5")}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
