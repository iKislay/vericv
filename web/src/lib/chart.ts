export type Point = [x: number, y: number];

const CHART_COLORS = [
  "var(--chart-1, #4785ff)",
  "var(--chart-2, #2ba597)",
  "var(--chart-3, #e59a2f)",
  "var(--chart-4, #de5f86)",
  "var(--chart-5, #8b6cf0)",
];

// hues are assigned by series position and never cycled; a sixth series reuses gray
export const seriesColor = (index: number, color?: string) =>
  color ?? CHART_COLORS[index] ?? "var(--muted-foreground)";

export function scaleLinear([d0, d1]: [number, number], [r0, r1]: [number, number]) {
  const span = d1 - d0 || 1;
  return (value: number) => r0 + ((value - d0) / span) * (r1 - r0);
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export const formatCompact = (value: number) => compact.format(value);

const round = (n: number) => +n.toFixed(2);

function linePath(points: Point[]): string {
  return points.map(([x, y], i) => `${i ? "L" : "M"}${round(x)},${round(y)}`).join("");
}

// monotone cubic (fritsch-carlson) so the curve never overshoots a data point
export function smoothPath(points: Point[]): string {
  const n = points.length;
  if (n < 3) return linePath(points);
  const dx = points.slice(1).map(([x], i) => x - points[i][0]);
  const slope = points.slice(1).map(([, y], i) => (y - points[i][1]) / (dx[i] || 1));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const a = slope[i - 1];
    const b = slope[i];
    return a * b <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / a + (dx[i] + 2 * dx[i - 1]) / b);
  });
  let d = `M${round(points[0][0])},${round(points[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[i + 1];
    const h = dx[i] / 3;
    d += `C${round(x0 + h)},${round(y0 + h * tangent[i])} ${round(x1 - h)},${round(y1 - h * tangent[i + 1])} ${round(x1)},${round(y1)}`;
  }
  return d;
}

const polar =(cx: number, cy: number, r: number, angle: number): Point => [
  cx + r * Math.sin(angle),
  cy - r * Math.cos(angle),
];

// an open arc along one radius, for stroking with round caps
export function arcLine(cx: number, cy: number, r: number, start: number, end: number): string {
  const sweep = Math.min(end - start, Math.PI * 2 - 1e-4);
  if (sweep <= 0) return "";
  const [x0, y0] = polar(cx, cy, r, start);
  const [x1, y1] = polar(cx, cy, r, start + sweep);
  return `M${round(x0)},${round(y0)}A${r},${r} 0 ${sweep > Math.PI ? 1 : 0} 1 ${round(x1)},${round(y1)}`;
}
