import type { ElementType, HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export const HALO_PALETTES = {
  dusk: ["#4f7cff", "#a35cff", "#ff4f8b", "#ff9a3d"],
  ocean: ["#2563eb", "#06b6d4", "#34d399"],
  ember: ["#f43f5e", "#f97316", "#facc15"],
  aurora: ["#22d3ee", "#a78bfa", "#f472b6"],
};

export type HaloTextProps = HTMLAttributes<HTMLElement> & {
  palette?: keyof typeof HALO_PALETTES;
  colors?: string[];
  angle?: number;
  as?: "span" | "p" | "h1" | "h2" | "h3" | "h4";
};

export function HaloText({ palette = "dusk", colors, angle = 90, as = "span", className, style, ...props }: HaloTextProps) {
  const Tag: ElementType = as;
  return (
    <Tag
      data-slot="halo-text"
      style={{ backgroundImage: `linear-gradient(${angle}deg, ${(colors ?? HALO_PALETTES[palette]).join(", ")})`, ...style }}
      className={cn("bg-clip-text text-transparent [-webkit-background-clip:text] [box-decoration-break:clone]", className)}
      {...props}
    />
  );
}
