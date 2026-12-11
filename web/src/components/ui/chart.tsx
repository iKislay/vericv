"use client";

import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";

export type Format = (value: number) => string;

// a paint applied to a chart's marks only: svg defs it needs, a filter for the marks, and an optional series paint
export type ChartEffect = {
  defs: ReactNode;
  filter?: string;
  fill?: (color: string, index: number) => string;
};

// wraps marks inside an svg so the effect touches them and leaves axes, labels and tooltips plain
export function EffectLayer({ effect, children }: { effect?: ChartEffect; children: ReactNode }) {
  if (!effect) return <>{children}</>;
  return (
    <>
      <defs>{effect.defs}</defs>
      <g filter={effect.filter}>{children}</g>
    </>
  );
}

// html and canvas charts keep the effect's defs here and put effect.filter on their marks as a css filter
export function EffectDefs({ effect }: { effect?: ChartEffect }) {
  if (!effect) return null;
  return (
    <svg aria-hidden className="pointer-events-none absolute size-0 overflow-hidden">
      <defs>{effect.defs}</defs>
    </svg>
  );
}

// one value from 0 to 1 that drives every draw-in, skipped under reduced motion
export function useDrawIn(delay = 0) {
  const reduce = useReducedMotion();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const controls = animate(0, 1, { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1], onUpdate: setProgress });
    return () => controls.stop();
  }, [reduce, delay]);

  return reduce ? 1 : progress;
}

export function ChartTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: ReactNode[][] }) {
  return (
    <table className="sr-only">
      <caption>{caption}</caption>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, j) => (j === 0 ? <th key={j} scope="row">{cell}</th> : <td key={j}>{cell}</td>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// arrow keys walk the data (up and down by a row in a grid), home and end jump, escape lets go
export function useChartNav(count: number, columns = 1) {
  const [active, setActive] = useState<number | null>(null);

  const onKeyDown = (event: KeyboardEvent) => {
    const row = columns > 1 ? columns : 1;
    const step = { ArrowRight: 1, ArrowDown: row, ArrowLeft: -1, ArrowUp: -row }[event.key];
    let next: number | null | undefined;
    if (step) next = active === null ? 0 : (active + step + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else if (event.key === "Escape") next = null;
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  return {
    active,
    setActive,
    handlers: {
      tabIndex: 0,
      onKeyDown,
      onFocus: () => setActive((current) => current ?? count - 1),
      onBlur: () => setActive(null),
      onPointerLeave: () => setActive(null),
    },
  };
}

export const chartFocus =
  "rounded-[inherit] outline-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand";
