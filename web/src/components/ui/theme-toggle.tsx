"use client";

import * as React from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

export type ThemeToggleProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "icon" | "pill";
  onFeedback?: (event: "toggle") => void;
};

const PILL_CSS = `
.tt-capsule{rotate:-30deg;animation:tt-rock 3.2s ease-in-out infinite}
@keyframes tt-rock{50%{rotate:-12deg}}
@media (prefers-reduced-motion:reduce){.tt-capsule{animation:none}}
`;

export function revealTheme(update: () => void, x: number, y: number) {
  const doc = document as Document & {
    startViewTransition?: (callback: () => void | Promise<void>) => {
      ready: Promise<void>;
    };
  };

  if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    update();
    return;
  }

  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const transition = doc.startViewTransition(() => {
    flushSync(update);
  });

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 450,
          easing: "ease-in-out",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {});
}

export function ThemeToggle({
  variant = "icon",
  className,
  onClick,
  onFeedback,
  ...props
}: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();

  const toggleTheme = (event: React.MouseEvent<HTMLButtonElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    onFeedback?.("toggle");

    const nextTheme = resolvedTheme === "dark" ? "light" : "dark";

    const rect = event.currentTarget.getBoundingClientRect();
    revealTheme(
      () => setTheme(nextTheme),
      event.clientX || rect.left + rect.width / 2,
      event.clientY || rect.top + rect.height / 2,
    );
  };

  if (variant === "pill") {
    return (
      <button
        type="button"
        data-slot="theme-toggle"
        aria-label="Toggle theme"
        onClick={toggleTheme}
        className={cn(
          "group inline-flex size-14 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
        {...props}
      >
        <style>{PILL_CSS}</style>
        <span className="tt-capsule relative block h-11 w-5 overflow-hidden rounded-full bg-[linear-gradient(#2b2b2b_50%,#8b8f98_50%)] shadow-[0_6px_14px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:scale-110 motion-reduce:transition-none dark:bg-[linear-gradient(#c6f432_50%,#1c1c1c_50%)]">
          <span className="absolute inset-0 rounded-full bg-[linear-gradient(90deg,rgba(0,0,0,0.35),transparent_35%,rgba(255,255,255,0.55)_52%,transparent_68%,rgba(0,0,0,0.3))]" />
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      data-slot="theme-toggle"
      aria-label="Toggle theme"
      onClick={toggleTheme}
      className={cn(
        "relative inline-flex size-9 cursor-pointer items-center justify-center rounded-lg bg-secondary text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      <Sun className="h-5 w-5 rotate-0 scale-100 transition-transform duration-300 motion-reduce:transition-none dark:-rotate-90 dark:scale-0" />
      <Moon className="absolute h-5 w-5 rotate-90 scale-0 transition-transform duration-300 motion-reduce:transition-none dark:rotate-0 dark:scale-100" />
      <span className="sr-only">Toggle theme</span>
    </button>
  );
}
