"use client";

import { isValidElement, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

const TONES = {
  neutral: {
    soft: "bg-foreground/[0.06] text-foreground/75 ring-foreground/[0.09]",
    solid: "from-neutral-700 to-neutral-900 text-white ring-black/40 dark:from-neutral-100 dark:to-neutral-300 dark:text-neutral-900 dark:ring-white/40",
    outline: "text-foreground/75 ring-foreground/20",
  },
  brand: {
    soft: "bg-brand/[0.12] text-brand ring-brand/25",
    solid: "from-[#3884FF] to-[#096EFF] text-white ring-[#045EDE]/80",
    outline: "text-brand ring-brand/45",
  },
  success: {
    soft: "bg-emerald-500/[0.12] text-emerald-700 ring-emerald-500/25 dark:text-emerald-400",
    solid: "from-emerald-500 to-emerald-600 text-white ring-emerald-700/70",
    outline: "text-emerald-700 ring-emerald-500/45 dark:text-emerald-400",
  },
  warning: {
    soft: "bg-amber-500/[0.14] text-amber-700 ring-amber-500/30 dark:text-amber-400",
    solid: "from-amber-300 to-amber-400 text-amber-950 ring-amber-600/60",
    outline: "text-amber-700 ring-amber-500/50 dark:text-amber-400",
  },
  danger: {
    soft: "bg-red-500/[0.12] text-red-600 ring-red-500/25 dark:text-red-400",
    solid: "from-red-500 to-red-600 text-white ring-red-700/70",
    outline: "text-red-600 ring-red-500/45 dark:text-red-400",
  },
};

const VARIANTS = {
  soft: "shadow-[inset_0_1px_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]",
  solid: "bg-linear-to-b shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_1px_2px_rgba(0,0,0,0.14)]",
  outline: "bg-transparent",
};

const SIZES = {
  sm: { root: "h-5 rounded-[8px] text-[11px] [&_svg]:size-3", inner: "gap-1 px-2", square: "w-5 justify-center" },
  md: { root: "h-6 rounded-[10px] text-xs [&_svg]:size-3.5", inner: "gap-1.5 px-2.5", square: "w-6 justify-center" },
  lg: { root: "h-7 rounded-[12px] text-[13px] [&_svg]:size-4", inner: "gap-1.5 px-3", square: "w-7 justify-center" },
};

export type BadgeProps = Omit<
  ComponentProps<"span">,
  "children" | "onDrag" | "onDragStart" | "onDragEnd" | "onAnimationStart"
> & {
  tone?: keyof typeof TONES;
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  icon?: ReactNode;
  children?: ReactNode;
};

const iconIds = new WeakMap<object, string>();
let nextIconId = 0;

// keyed by component type so swapping one icon for another morphs instead of staying mounted
function iconKey(icon: ReactNode) {
  if (!isValidElement(icon)) return "icon";
  if (icon.key !== null) return icon.key;
  if (typeof icon.type === "string") return icon.type;
  if (!iconIds.has(icon.type)) iconIds.set(icon.type, `icon-${nextIconId++}`);
  return iconIds.get(icon.type)!;
}

// each digit is a column of 0 to 9 that springs to its number, so counts roll like an odometer
function Digit({ value, reduce }: { value: number; reduce: boolean }) {
  return (
    <span className="relative inline-block h-[1em] w-[0.62em] overflow-hidden leading-none">
      <motion.span
        className="absolute inset-x-0 top-0 flex flex-col"
        initial={false}
        animate={{ y: `${-value}em` }}
        transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 26 }}
      >
        {Array.from({ length: 10 }, (_, n) => (
          <span key={n} className="h-[1em] text-center">
            {n}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

export function Badge({
  tone = "neutral",
  variant = "soft",
  size = "md",
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  const reduce = useReducedMotion() ?? false;
  const iconOnly = !!icon && (children === undefined || children === null || children === "");
  const count = typeof children === "number" ? String(Math.max(0, Math.floor(children))) : null;
  const inner = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();

  // the badge springs to the width of whatever it now says instead of snapping
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.offsetWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const spring = reduce ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 34 };

  return (
    <motion.span
      data-slot="badge"
      initial={false}
      animate={width === undefined ? undefined : { width }}
      transition={spring}
      className={cn(
        "relative inline-flex shrink-0 overflow-hidden align-middle font-semibold tracking-[-0.005em] whitespace-nowrap tabular-nums ring-1 ring-inset transition-[color,background-color,box-shadow,--tw-gradient-from,--tw-gradient-to] duration-300 [corner-shape:squircle] motion-reduce:transition-none",
        SIZES[size].root,
        VARIANTS[variant],
        TONES[tone][variant],
        className,
      )}
      {...props}
    >
      <span ref={inner} className={cn("relative inline-flex h-full shrink-0 items-center", iconOnly ? SIZES[size].square : SIZES[size].inner)}>
        <AnimatePresence mode="popLayout" initial={false}>
          {icon && (
            <motion.span
              key={iconKey(icon)}
              className="inline-flex shrink-0"
              aria-hidden
              initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, filter: "blur(2px)" }}
              animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, filter: "blur(2px)" }}
              transition={reduce ? { duration: 0.12 } : { type: "spring", stiffness: 560, damping: 30 }}
            >
              {icon}
            </motion.span>
          )}
        </AnimatePresence>
        {count !== null ? (
          <>
            <span className="sr-only">{count}</span>
            <span aria-hidden className="inline-flex">
              {count.split("").map((d, i) => (
                <Digit key={count.length - i} value={Number(d)} reduce={reduce} />
              ))}
            </span>
          </>
        ) : (
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={typeof children === "string" ? children : "content"}
              className="inline-flex items-center gap-[inherit]"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: "60%", filter: "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: "-60%", filter: "blur(3px)" }}
              transition={reduce ? { duration: 0.12 } : { type: "spring", stiffness: 480, damping: 34 }}
            >
              {children}
            </motion.span>
          </AnimatePresence>
        )}
      </span>
    </motion.span>
  );
}
