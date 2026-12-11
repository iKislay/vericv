"use client";

import { useEffect, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export type DotGlobeAnimation = "think" | "ponder" | "process" | "work" | "reason" | "read" | "transfer" | "search" | "compact" | "parallel";
export type DotGlobePattern = "rings" | "fibonacci" | "grid";
export type DotGlobeDirection = "left" | "right" | "up" | "down";

type DotGlobeProps = Omit<ComponentProps<"div">, "color"> & {
  animation?: DotGlobeAnimation;
  pattern?: DotGlobePattern;
  dotSize?: number;
  density?: number;
  size?: number;
  duration?: number;
  gap?: number;
  stagger?: number;
  direction?: DotGlobeDirection;
  from?: "top" | "bottom";
  lift?: number;
  depth?: number;
  width?: number;
  waves?: number;
  moves?: number;
  tilt?: number;
  color?: string;
  backOpacity?: number;
  paused?: boolean;
  label?: string;
};

type Motion = {
  duration: number;
  gap: number;
  stagger: number;
  direction: DotGlobeDirection;
  from: "top" | "bottom";
  lift: number;
  depth: number;
  width: number;
  moves: number;
  waves: number;
};

const ANIMATIONS: DotGlobeAnimation[] = ["think", "ponder", "process", "work", "reason", "read", "transfer", "search", "compact", "parallel"];

const DEFAULTS: Motion = { duration: 1, gap: 0.4, stagger: 0.1, direction: "left", from: "top", lift: 0.16, depth: 0.2, width: 3.5, moves: 4, waves: 2 };

// at the shared 1s these push too many rings at once or sweep a row faster than the eye can follow
export const DOT_GLOBE_DEFAULTS: Partial<Record<DotGlobeAnimation, Partial<Motion>>> = {
  process: { duration: 0.5, stagger: 0.14 },
  read: { duration: 2 },
  search: { duration: 2.4 },
  compact: { duration: 1.8 },
  parallel: { duration: 2 },
};

type Settings = Motion & {
  animation: DotGlobeAnimation;
  pattern: DotGlobePattern;
  dotSize: number;
  density: number;
  size: number;
  tilt: number;
  backOpacity: number;
  paused: boolean;
};

export function DotGlobe({
  animation = "think",
  pattern = "rings",
  dotSize = 3,
  density = 12,
  size = 160,
  duration,
  gap,
  stagger,
  direction,
  from,
  lift,
  depth,
  width,
  moves,
  waves,
  tilt = 18,
  color = "currentColor",
  backOpacity = 0.2,
  paused = false,
  label = "Thinking",
  className,
  style,
  ...props
}: DotGlobeProps) {
  const active = ANIMATIONS.includes(animation) ? animation : "think";
  const passed = { duration, gap, stagger, direction, from, lift, depth, width, moves, waves };
  const motion: Motion = { ...DEFAULTS, ...DOT_GLOBE_DEFAULTS[active] };
  for (const key of Object.keys(passed) as (keyof Motion)[]) if (passed[key] !== undefined) Object.assign(motion, { [key]: passed[key] });
  const settings: Settings = { animation: active, pattern, dotSize, density, size, tilt, backOpacity, paused, ...motion };

  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tintRef = useRef<HTMLSpanElement>(null);
  // only the first size reaches the dom through react; after that the loop glides it
  const [initialSize] = useState(size);
  const latest = useRef(settings);
  const wakeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    latest.current = settings;
    wakeRef.current?.();
  });

  useEffect(() => {
    const wrapper = wrapperRef.current;
    const canvas = canvasRef.current;
    const tint = tintRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrapper || !canvas || !tint || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sceneNow = scene();
    const glides = {} as Record<string, Glide>;
    const v = {} as Values;
    let shapes = [{ key: globeKey(latest.current), shape: buildGlobe(latest.current), fade: glide(1) }];
    const frameInfo: Frame = { v, layers: [], size: 1 };
    let shownSize = -1;
    let frame = 0;
    let last = 0;
    let onScreen = false;
    let tintCss = "";
    let tintRgba: number[] = [0, 0, 0, 1];
    const visible = () => onScreen && document.visibilityState === "visible";

    // read through a hidden span so currentColor and css variables resolve, and follow theme changes
    const colorNow = () => {
      const css = getComputedStyle(tint).color;
      if (css !== tintCss) [tintCss, tintRgba] = [css, parseColor(css)];
      const [red, green, blue, alpha] = tintRgba;
      return { red, green, blue, alpha };
    };

    const targetsNow = () => {
      const s = latest.current;
      return { ...targetsOf(s), ...colorNow(), size: s.size, rate: s.paused ? 0 : 1 } as Record<string, number>;
    };
    for (const [k, value] of Object.entries(targetsNow())) glides[k] = glide(value);
    const glideKeys = Object.keys(glides);
    const glideList = glideKeys.map((k) => glides[k]);
    const layers: Layer[] = [];
    frameInfo.layers = layers;

    const read = () => {
      for (let i = 0; i < glideKeys.length; i++) v[glideKeys[i]] = glideList[i].value;
      layers.length = shapes.length;
      for (let i = 0; i < shapes.length; i++) {
        const layer = (layers[i] ??= { shape: shapes[i].shape, fade: 0 });
        layer.shape = shapes[i].shape;
        layer.fade = shapes[i].fade.value;
      }
      frameInfo.size = Math.max(1, v.size);
    };

    const sync = () => {
      const s = latest.current;
      for (const [k, value] of Object.entries(targetsNow())) glides[k].target = value;
      const key = globeKey(s);
      const prev = shapes[shapes.length - 1];
      if (key !== prev.key) {
        for (const shape of shapes) shape.fade.target = 0;
        const fade = glide(0);
        fade.target = 1;
        const next = { key, shape: buildGlobe(s), fade };
        morphGlobe(prev.shape, next.shape, prev.fade.value);
        shapes.push(next);
      }
      if (reduceMotion.matches) {
        glides.rate.target = 0;
        for (const g of glideList) snap(g);
        for (const shape of shapes) snap(shape.fade);
      }
    };

    const draw = () => {
      read();
      const px = frameInfo.size;
      if (px !== shownSize) {
        shownSize = px;
        wrapper.style.width = wrapper.style.height = `${px}px`;
        canvas.style.width = canvas.style.height = `${px}px`;
        const device = Math.round(px * dpr);
        // both sides: a fresh canvas is 300x150, so its width alone can already match
        if (canvas.width !== device || canvas.height !== device) canvas.width = canvas.height = device;
      }
      ctx.setTransform(canvas.width / px, 0, 0, canvas.width / px, 0, 0);
      ctx.clearRect(0, 0, px, px);
      sceneNow.draw(ctx, frameInfo);
      ctx.globalAlpha = 1;
    };

    const tick = (now: number) => {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      let moving = false;
      Object.entries(colorNow()).forEach(([k, value]) => (glides[k].target = value));
      for (let i = 0; i < glideKeys.length; i++) {
        const k = glideKeys[i];
        const g = glideList[i];
        const time = k === "rate" ? (g.target > 0 ? START_SETTLE : STOP_SETTLE) : (SETTLE_BY_KEY[k] ?? SETTLE);
        if (stepGlide(g, dt, time)) moving = true;
      }
      let gone = false;
      for (const shape of shapes) {
        if (stepGlide(shape.fade, dt, BLEND_SETTLE)) moving = true;
        if (shape.fade.target <= 0 && shape.fade.value <= 0) gone = true;
      }
      if (gone) shapes = shapes.filter((shape) => shape.fade.target > 0 || shape.fade.value > 0);
      read();
      sceneNow.advance(dt, frameInfo);
      draw();
      frame = visible() && (moving || glides.rate.value > 0) ? requestAnimationFrame(tick) : 0;
    };

    const wake = () => {
      sync();
      if (frame || !visible()) return;
      last = 0;
      frame = requestAnimationFrame(tick);
    };

    const sleepOrWake = () => {
      if (visible()) wake();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    // starts asleep: the first report wakes it, so a page of loaders only paints the ones in view
    const observer = new IntersectionObserver(
      (entries) => {
        onScreen = entries[entries.length - 1].isIntersecting;
        sleepOrWake();
      },
      { rootMargin: "64px" },
    );
    observer.observe(wrapper);

    wakeRef.current = wake;
    reduceMotion.addEventListener("change", wake);
    document.addEventListener("visibilitychange", sleepOrWake);
    sync();
    return () => {
      cancelAnimationFrame(frame);
      wakeRef.current = null;
      observer.disconnect();
      reduceMotion.removeEventListener("change", wake);
      document.removeEventListener("visibilitychange", sleepOrWake);
    };
  }, []);

  return (
    <div
      ref={wrapperRef}
      data-slot="dot-globe"
      role="status"
      aria-label={label}
      className={cn("shrink-0", className)}
      style={{ width: initialSize, height: initialSize, ...style }}
      {...props}
    >
      <span ref={tintRef} hidden style={{ color }} />
      <canvas ref={canvasRef} className="block" style={{ width: initialSize, height: initialSize }} />
    </div>
  );
}

// glide times are a spring's time constant: about 90% there after twice the time
const SETTLE = 0.12;
const FADE_SETTLE = 0.075;
const BLEND_SETTLE = 0.15;
const STOP_SETTLE = 0.15;
const START_SETTLE = 0.2;

const SETTLE_BY_KEY: Record<string, number> = {
  red: FADE_SETTLE,
  green: FADE_SETTLE,
  blue: FADE_SETTLE,
  alpha: FADE_SETTLE,
  backOpacity: FADE_SETTLE,
  dir: BLEND_SETTLE,
  from: BLEND_SETTLE,
  down: BLEND_SETTLE,
  ...Object.fromEntries(ANIMATIONS.map((name) => [`mix_${name}`, BLEND_SETTLE])),
};

type Glide = { value: number; velocity: number; target: number };

function glide(value: number): Glide {
  return { value, velocity: 0, target: value };
}

function snap(g: Glide) {
  g.value = g.target;
  g.velocity = 0;
}

// critically damped spring: no jump, no overshoot; false once at rest
function stepGlide(g: Glide, dt: number, time: number) {
  if (g.value === g.target && g.velocity === 0) return false;
  const omega = 2 / time;
  const x = omega * dt;
  const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = g.value - g.target;
  const temp = (g.velocity + omega * change) * dt;
  g.velocity = (g.velocity - omega * temp) * decay;
  g.value = g.target + (change + temp) * decay;
  if (Math.abs(g.value - g.target) < 1e-3 && Math.abs(g.velocity) < 1e-3) snap(g);
  return true;
}

type Values = Record<string, number>;
type Layer = { shape: GlobeShape; fade: number };
type Frame = { v: Values; layers: Layer[]; size: number };
type Scene = { advance(dt: number, frame: Frame): void; draw(ctx: CanvasRenderingContext2D, frame: Frame): void };

let probe: CanvasRenderingContext2D | null = null;

function parseColor(color: string): number[] {
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return [0, 0, 0, 1];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#000";
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}

type GlobePoint = { x: number; y: number; z: number; row: number; step: number };
type Placed = { x: number; y: number; z: number; size: number; dim: number };
type Place = (point: GlobePoint, out: Placed) => void;

const BACK_SCALE = 0.35;
// rows the spiral stripe drops over one full turn, as a fraction of all rows
const SPIRAL_PITCH = 0.5;

function rowsOf(s: Settings) {
  return Math.max(3, Math.round(s.density));
}

function buildPoints(pattern: DotGlobePattern, rows: number) {
  const points: GlobePoint[] = [];

  if (pattern === "fibonacci") {
    // the spiral has no rows: band by height, and let the step wind down the arms; its seam sits at the back
    const count = Math.round(rows * rows * 1.25);
    const pitch = rows * SPIRAL_PITCH;
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2;
      const r = Math.sqrt(1 - y * y);
      const a = i * GOLDEN;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const around = Math.atan2(-x, z) / (Math.PI * 2) + 0.5;
      points.push({ x, y, z, row: Math.round(((1 - y) / 2) * rows), step: ((1 - y) / 2) * rows + around * pitch });
    }
    return { points, steps: rows + pitch };
  }

  points.push({ x: 0, y: 1, z: 0, row: 0, step: 0 }, { x: 0, y: -1, z: 0, row: rows, step: rows });
  const cols = rows * 2;
  for (let i = 1; i < rows; i++) {
    const lat = Math.PI / 2 - (i / rows) * Math.PI;
    const y = Math.sin(lat);
    const r = Math.cos(lat);
    const n = pattern === "grid" ? cols : Math.max(1, Math.round(cols * r));
    const offset = pattern === "grid" ? 0 : (i % 2) * (Math.PI / n);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + offset;
      points.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, row: i, step: i });
    }
  }
  return { points, steps: rows };
}

type GlobeShape = {
  pattern: DotGlobePattern;
  points: GlobePoint[];
  rows: number;
  steps: number;
  placed: Placed[];
  order: number[];
  // accumulated per row so a timing change mid-turn bends the motion instead of jumping it
  rowAngles: Float64Array;
  rowSin: Float64Array;
  rowCos: Float64Array;
  fade: number;
  arrival: { from: GlobeShape; source: Int32Array; frozen: number | null } | null;
  leaving: { to: GlobeShape; target: Int32Array; kept: Uint8Array; start: number } | null;
};

function buildGlobe(s: Settings): GlobeShape {
  const rows = rowsOf(s);
  const { points, steps } = buildPoints(s.pattern, rows);
  return {
    pattern: s.pattern,
    points,
    rows,
    steps,
    placed: points.map((): Placed => ({ x: 0, y: 0, z: 0, size: 1, dim: 1 })),
    order: points.map((_, i) => i),
    rowAngles: new Float64Array(rows + 1),
    rowSin: new Float64Array(rows + 1),
    rowCos: new Float64Array(rows + 1).fill(1),
    fade: 1,
    arrival: null,
    leaving: null,
  };
}

function nearest(from: GlobePoint[], to: GlobePoint[]) {
  const out = new Int32Array(to.length);
  for (let i = 0; i < to.length; i++) {
    const p = to[i];
    let best = -Infinity;
    for (let j = 0; j < from.length; j++) {
      const q = from[j];
      const dot = p.x * q.x + p.y * q.y + p.z * q.z;
      if (dot > best) {
        best = dot;
        out[i] = j;
      }
    }
  }
  return out;
}

// new dots set off from their closest old dot; old dots nobody picked glide into their closest new dot and fade
function morphGlobe(from: GlobeShape, to: GlobeShape, fade: number) {
  if (from.arrival) {
    if (fade < 1) from.arrival.frozen = fade;
    else from.arrival = null;
  }
  const source = nearest(from.points, to.points);
  const kept = new Uint8Array(from.points.length);
  for (const j of source) kept[j] = 1;
  to.arrival = { from, source, frozen: null };
  from.leaving = { to, target: nearest(to.points, from.points), kept, start: Math.max(1e-3, fade) };
}

function globeKey(s: Settings) {
  return `${s.pattern}:${rowsOf(s)}`;
}

function lerpPlaced(a: Placed, b: Placed, t: number) {
  b.x = a.x + (b.x - a.x) * t;
  b.y = a.y + (b.y - a.y) * t;
  b.z = a.z + (b.z - a.z) * t;
  b.size = a.size + (b.size - a.size) * t;
  b.dim = a.dim + (b.dim - a.dim) * t;
}

function rgb(v: Values) {
  return `rgb(${v.red} ${v.green} ${v.blue})`;
}

function drawGlobe(ctx: CanvasRenderingContext2D, { v, layers, size }: Frame, radius: number, placeFor: (shape: GlobeShape) => Place) {
  const dotSize = Math.max(0, v.dotSize);
  const backOpacity = v.backOpacity;
  const center = size / 2;
  const tiltRad = (v.tilt * Math.PI) / 180;
  const sinT = Math.sin(tiltRad);
  const cosT = Math.cos(tiltRad);

  const placers = new Map<GlobeShape, Place>();
  let lastShape: GlobeShape | null = null;
  let lastPlace: Place | null = null;
  const placerOf = (shape: GlobeShape) => {
    if (shape === lastShape) return lastPlace!;
    let place = placers.get(shape);
    if (!place) placers.set(shape, (place = placeFor(shape)));
    lastShape = shape;
    lastPlace = place;
    return place;
  };
  const scratch: Placed[] = [];
  const toward: Placed = { x: 0, y: 0, z: 0, size: 1, dim: 1 };

  const placeAt = (shape: GlobeShape, i: number, out: Placed, depth = 0) => {
    out.size = out.dim = 1;
    placerOf(shape)(shape.points[i], out);
    const arrival = shape.arrival;
    if (!arrival) return;
    const t = arrival.frozen ?? shape.fade;
    if (t >= 1) return;
    const start = (scratch[depth] ??= { x: 0, y: 0, z: 0, size: 1, dim: 1 });
    placeAt(arrival.from, arrival.source[i], start, depth + 1);
    lerpPlaced(start, out, t);
  };

  for (const layer of layers) {
    layer.shape.fade = layer.fade;
    if (layer.shape.arrival && !layer.shape.leaving && layer.shape.fade >= 1) layer.shape.arrival = null;
  }

  ctx.fillStyle = rgb(v);
  for (const { shape, fade } of layers) {
    const { points, placed, order, leaving } = shape;
    const keep = leaving ? Math.min(1, Math.max(0, fade / leaving.start)) : 1;
    for (let i = 0; i < points.length; i++) {
      const p = placed[i];
      placeAt(shape, i, p);
      if (leaving) {
        if (leaving.kept[i]) p.dim = 0;
        else {
          placeAt(leaving.to, leaving.target[i], toward);
          lerpPlaced(p, toward, 1 - keep);
          Object.assign(p, toward);
          p.dim *= keep;
        }
      }
      const { y, z } = p;
      p.y = y * cosT - z * sinT;
      p.z = y * sinT + z * cosT;
    }
    order.sort((i, j) => placed[i].z - placed[j].z);

    for (const i of order) {
      const p = placed[i];
      if (p.dim <= 0) continue;
      const near = Math.min(1, Math.max(0, (p.z + 1) / 2));
      const r = (dotSize / 2) * (BACK_SCALE + (1 - BACK_SCALE) * near) * p.size;
      ctx.globalAlpha = v.alpha * (backOpacity + (1 - backOpacity) * near) * p.dim;
      ctx.beginPath();
      ctx.arc(center + p.x * radius, center - p.y * radius, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function easeInOutCubic(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const curveX = (s: number) => ((ax * s + bx) * s + cx) * s;
  const curveY = (s: number) => ((ay * s + by) * s + cy) * s;
  const slopeX = (s: number) => (3 * ax * s + 2 * bx) * s + cx;
  return (t: number) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    // newton first, bisection for the flat spots
    let s = t;
    for (let i = 0; i < 6; i++) {
      const dx = curveX(s) - t;
      const slope = slopeX(s);
      if (Math.abs(dx) < 1e-6) return curveY(s);
      if (Math.abs(slope) < 1e-6) break;
      s -= dx / slope;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    for (let i = 0; i < 20; i++) {
      const x = curveX(s);
      if (Math.abs(x - t) < 1e-6) break;
      if (x < t) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return curveY(s);
  };
}

const easeOut = cubicBezier(0.23, 1, 0.32, 1);
const easeInOut = cubicBezier(0.77, 0, 0.175, 1);

// leaves room for a ring at the peak of its push, so switching animation never resizes the orb
function radiusOf({ v, size }: Frame) {
  return (size / 2 - Math.max(0, v.dotSize)) / (1 + Math.max(0, v.lift));
}

// gap at which a spin turn is fully eased; smaller gaps blend toward a linear spin
const SPIN_EASE_GAP = 0.2;
const CASCADE_REALIGN = 0.12;
const TIDE_SUNK_OPACITY = 0.55;

type MoveLoop = { at: number; rested: number };

// progress is kept rather than derived from a cycle, so a timing change only changes speed and never jumps
function runMoveLoop(loop: MoveLoop, seconds: number, length: number, gap: number, moved?: (from: number, to: number) => void) {
  for (let guard = 0; guard < 16 && seconds > 0; guard++) {
    if (loop.at < 1) {
      const from = loop.at;
      const need = (1 - from) * length;
      loop.at = seconds < need ? from + seconds / length : 1;
      seconds -= Math.min(seconds, need);
      moved?.(from, loop.at);
    } else {
      const need = Math.max(0, gap - loop.rested);
      if (seconds < need) {
        loop.rested += seconds;
        seconds = 0;
      } else {
        seconds -= need;
        loop.at = loop.rested = 0;
      }
    }
  }
}

function waveAt(d: number, mid: number, half: number) {
  const dist = Math.abs(d - mid) / half;
  return dist < 1 ? Math.cos((Math.PI / 2) * dist) ** 2 : 0;
}

function spinAround(sinA: number, cosA: number, { x, y, z }: GlobePoint, out: Placed) {
  out.x = x * cosA + z * sinA;
  out.y = y;
  out.z = -x * sinA + z * cosA;
}

// only x and z scale: each ring widens or narrows around the vertical axis and never leaves its height
function scaleRing(s: number, { x, y, z }: GlobePoint, out: Placed) {
  out.x = x * s;
  out.y = y;
  out.z = z * s;
}

function holdStill({ x, y, z }: GlobePoint, out: Placed) {
  out.x = x;
  out.y = y;
  out.z = z;
}

function targetsOf(s: Settings) {
  const sideways = s.direction === "right" ? -1 : 1;
  const out: Values = {
    dotSize: s.dotSize,
    tilt: s.tilt,
    backOpacity: s.backOpacity,
    duration: s.duration,
    gap: s.gap,
    stagger: s.stagger,
    dir: sideways,
    from: s.from === "bottom" ? 1 : 0,
    down: s.direction === "down" ? 1 : 0,
    lift: s.lift,
    depth: s.depth,
    width: s.width,
    moves: s.moves,
    waves: Math.min(SWARM_MAX, Math.max(1, Math.round(s.waves))),
  };
  for (const name of ANIMATIONS) out[`mix_${name}`] = name === s.animation ? 1 : 0;
  return out;
}

function thinkScene(): Scene {
  const loop: MoveLoop = { at: 0, rested: 0 };
  let angle = 0;
  return {
    advance(dt, { v }) {
      const gap = Math.max(0, v.gap);
      // a gentler ease than easeInOut: a faster middle strobes the lattice
      const ease = Math.min(1, gap / SPIN_EASE_GAP);
      const turned = (x: number) => x + (easeInOutCubic(x) - x) * ease;
      runMoveLoop(loop, dt * v.rate, Math.max(0.05, v.duration), gap, (from, to) => {
        angle = (angle + (turned(to) - turned(from)) * Math.PI * 2 * v.dir) % (Math.PI * 2);
      });
    },
    draw(ctx, frame) {
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      drawGlobe(ctx, frame, radiusOf(frame), () => (p, out) => spinAround(sinA, cosA, p, out));
    },
  };
}

function ponderScene(): Scene {
  // kept in seconds, not as a fraction of the cycle, so a gap change never shifts rows mid-turn
  let now = 0;
  return {
    advance(dt, { v, layers }) {
      const shapes = layers.map((layer) => layer.shape);
      const turn = Math.max(0.05, v.duration);
      const stagger = Math.max(0, v.stagger);
      const cycle = Math.max(...shapes.map((shape) => shape.rows)) * stagger + turn + Math.max(0, v.gap);
      const settle = 1 - Math.exp(-dt / CASCADE_REALIGN);
      const from = now;
      const to = now + dt * v.rate;
      const progress = (time: number, l: number) => {
        const whole = Math.floor(time / cycle);
        return whole + Math.min(1, Math.max(0, (time - whole * cycle - l * stagger) / turn));
      };
      const turnsAt = (time: number, l: number) => {
        const x = progress(time, l);
        const whole = Math.floor(x);
        return whole + easeInOutCubic(x - whole);
      };
      for (const shape of shapes) {
        for (let l = 0; l <= shape.rows; l++) {
          let a = (shape.rowAngles[l] + (turnsAt(to, l) - turnsAt(from, l)) * Math.PI * 2 * v.dir) % (Math.PI * 2);
          // a resting row eases back square if a timing change left it skewed
          if (progress(to, l) % 1 === 0) a -= (a - Math.PI * 2 * Math.round(a / (Math.PI * 2))) * settle;
          shape.rowAngles[l] = a;
          shape.rowSin[l] = Math.sin(a);
          shape.rowCos[l] = Math.cos(a);
        }
      }
      now = to % cycle;
    },
    draw(ctx, frame) {
      drawGlobe(ctx, frame, radiusOf(frame), ({ rowSin, rowCos }) => (p, out) => spinAround(rowSin[p.row], rowCos[p.row], p, out));
    },
  };
}

function processScene(): Scene {
  let now = 0;
  const spanOf = ({ v, layers }: Frame) => Math.max(...layers.map((layer) => layer.shape.steps)) * Math.max(0, v.stagger);
  return {
    advance(dt, frame) {
      now = (now + dt * frame.v.rate) % (spanOf(frame) + Math.max(0.05, frame.v.duration) + Math.max(0, frame.v.gap));
    },
    draw(ctx, frame) {
      const { v } = frame;
      const lift = Math.max(0, v.lift);
      const turn = Math.max(0.05, v.duration);
      const stagger = Math.max(0, v.stagger);
      const span = spanOf(frame);
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        // a shorter orb fading out mid-change starts later so both finish together
        const lead = span - steps * stagger;
        return (p, out) => {
          const d = p.step + (steps - 2 * p.step) * v.from;
          const t = Math.min(1, Math.max(0, (now - lead - d * stagger) / turn));
          scaleRing(1 + lift * Math.sin(Math.PI * t) ** 2, p, out);
        };
      });
    },
  };
}

function workScene(): Scene {
  const loop: MoveLoop = { at: 0, rested: 0 };
  return {
    advance(dt, { v }) {
      runMoveLoop(loop, dt * v.rate, Math.max(0.05, v.duration), Math.max(0, v.gap));
    },
    draw(ctx, frame) {
      const { v } = frame;
      const sink = Math.min(0.9, Math.max(0, v.depth));
      const half = Math.max(0.5, v.width) / 2;
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        // starts and ends fully off the orb so it enters and leaves softly
        const mid = -half + loop.at * (steps + half * 2);
        return (p, out) => {
          const w = waveAt(p.step + (steps - 2 * p.step) * v.from, mid, half);
          const s = 1 - sink * w;
          scaleRing(s, p, out);
          out.size = s;
          out.dim = 1 - (1 - TIDE_SUNK_OPACITY) * w * Math.min(1, sink * 4);
        };
      });
    },
  };
}

type Turn = { id: number; axis: "row" | "column"; layer: -1 | 0 | 1; sign: 1 | -1 };

type TwistState = {
  base: Float64Array;
  pos: Float64Array;
  quarter: Float64Array;
  flip: number;
  edge: number;
  index: Map<GlobePoint, number>;
  turning: Uint8Array;
  taken: Set<number>;
};

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
// without slack, rounding puts one dot of a mirrored pair in a layer and not the other
const EDGE_SLACK = 1e-7;

function snappedQuarter(n: number) {
  return ((Math.PI * 2) / n) * Math.max(1, Math.round(n / 4));
}

function buildTwist({ points, rows, pattern }: GlobeShape): TwistState {
  const count = points.length;
  const cols = rows * 2;
  // the spiral maps onto itself under a half turn about one horizontal axis; turn that axis to the column axis
  const frame = pattern === "fibonacci" ? (((count - 1) * GOLDEN) / 2) % Math.PI : 0;
  const sinF = Math.sin(frame);
  const cosF = Math.cos(frame);
  const base = new Float64Array(count * 3);
  const quarter = new Float64Array(count);
  points.forEach(({ x, y, z, row }, i) => {
    base[i * 3] = x * cosF + z * sinF;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = -x * sinF + z * cosF;
    // each ring turns by its own nearest quarter so it lands back on its own dots
    if (pattern === "fibonacci") quarter[i] = Math.PI * 2;
    else if (pattern === "grid") quarter[i] = snappedQuarter(cols);
    else {
      const r = Math.cos(Math.PI / 2 - (row / rows) * Math.PI);
      quarter[i] = row === 0 || row === rows ? Math.PI / 2 : snappedQuarter(Math.max(1, Math.round(cols * r)));
    }
  });
  // thirds like a 3x3 cube, cut halfway between two rows so no ring is ever split
  const cut = Math.round(rows / 3 - 0.5) + 0.5;
  return {
    base,
    pos: base.slice(),
    quarter,
    // with an odd row count, mirrored rings sit half a step apart, so a half flip would land between dots
    flip: pattern === "rings" && rows % 2 === 1 ? Math.PI * 2 : Math.PI,
    edge: Math.cos((cut / rows) * Math.PI),
    index: new Map(points.map((p, i) => [p, i])),
    turning: new Uint8Array(count),
    taken: new Set(),
  };
}

function rotateDot(pos: Float64Array, i: number, turn: Turn, angle: number, out: { x: number; y: number; z: number }) {
  const x = pos[i * 3];
  const y = pos[i * 3 + 1];
  const z = pos[i * 3 + 2];
  const sinA = Math.sin(angle);
  const cosA = Math.cos(angle);
  if (turn.axis === "row") {
    out.x = x * cosA + z * sinA;
    out.y = y;
    out.z = -x * sinA + z * cosA;
  } else {
    out.x = x;
    out.y = y * cosA - z * sinA;
    out.z = y * sinA + z * cosA;
  }
}

function reasonScene(): Scene {
  const states = new WeakMap<GlobeShape, TwistState>();
  const stateOf = (shape: GlobeShape) => {
    let state = states.get(shape);
    if (!state) states.set(shape, (state = buildTwist(shape)));
    return state;
  };
  let scramble: Turn[] = [];
  let nextId = 0;
  let stage: "scramble" | "hold" | "solve" | "rest" = "rest";
  let at = 0;
  let t = 1;
  let turnNow: Turn | null = null;

  const current = (): Turn | null => {
    if (stage === "scramble") return scramble[at];
    if (stage === "solve") {
      const turn = scramble[scramble.length - 1 - at];
      return { ...turn, sign: turn.sign === 1 ? -1 : 1 };
    }
    return null;
  };

  const newScramble = (v: Values) => {
    const out: Turn[] = [];
    for (let k = 0; k < Math.max(1, Math.round(v.moves)); k++) {
      const prev = out[k - 1];
      let turn: Turn;
      // never the same layer twice in a row, or the two turns read as one
      do {
        turn = {
          id: nextId++,
          axis: Math.random() < 0.5 ? "row" : "column",
          layer: (Math.floor(Math.random() * 3) - 1) as Turn["layer"],
          sign: Math.random() < 0.5 ? 1 : -1,
        };
      } while (prev && prev.axis === turn.axis && prev.layer === turn.layer);
      out.push(turn);
    }
    return out;
  };

  const begin = (turn: Turn, shapes: GlobeShape[]) => {
    for (const shape of shapes) {
      const { pos, turning, edge, taken } = stateOf(shape);
      turning.fill(0);
      // an orb that morphed in midway only undoes the turns it took
      if (stage === "solve" && !taken.has(turn.id)) continue;
      const offset = turn.axis === "row" ? 1 : 0;
      for (let i = 0; i < turning.length; i++) {
        const c = pos[i * 3 + offset];
        const layer = c > edge + EDGE_SLACK ? 1 : c < -edge - EDGE_SLACK ? -1 : 0;
        if (layer === turn.layer) turning[i] = 1;
      }
    }
  };

  const commit = (turn: Turn, shapes: GlobeShape[]) => {
    const out = { x: 0, y: 0, z: 0 };
    for (const shape of shapes) {
      const state = stateOf(shape);
      const { pos, turning, quarter, flip, taken } = state;
      let moved = false;
      for (let i = 0; i < turning.length; i++) {
        if (!turning[i]) continue;
        moved = true;
        rotateDot(pos, i, turn, (turn.axis === "row" ? quarter[i] : flip) * turn.sign, out);
        pos[i * 3] = out.x;
        pos[i * 3 + 1] = out.y;
        pos[i * 3 + 2] = out.z;
      }
      turning.fill(0);
      if (!moved) continue;
      if (stage === "scramble") taken.add(turn.id);
      else taken.delete(turn.id);
      // snap exactly back onto the pattern so rounding never builds up
      if (stage === "solve" && taken.size === 0) pos.set(state.base);
    }
  };

  const finish = (v: Values, shapes: GlobeShape[]) => {
    const turn = current();
    if (turn) commit(turn, shapes);
    t = 0;
    if (stage === "scramble" && ++at >= scramble.length) [stage, at] = ["hold", 0];
    else if (stage === "hold") [stage, at] = ["solve", 0];
    else if (stage === "solve" && ++at >= scramble.length) [stage, at] = ["rest", 0];
    else if (stage === "rest") [stage, at, scramble] = ["scramble", 0, newScramble(v)];
    const next = current();
    if (next) begin(next, shapes);
  };

  return {
    advance(dt, { v, layers }) {
      const shapes = layers.map((layer) => layer.shape);
      let left = dt * v.rate;
      for (let guard = 0; guard < 64 && (left > 0 || t >= 1); guard++) {
        if (t >= 1) {
          finish(v, shapes);
          continue;
        }
        const length = stage === "hold" || stage === "rest" ? Math.max(0, v.gap) : Math.max(0.05, v.duration);
        const need = (1 - t) * length;
        if (left < need) {
          t += left / length;
          left = 0;
        } else {
          left -= need;
          t = 1;
        }
      }
      turnNow = current();
    },
    draw(ctx, frame) {
      const turn = turnNow;
      const eased = turn ? easeInOut(Math.min(1, t)) : 0;
      drawGlobe(ctx, frame, radiusOf(frame), (shape) => {
        const { pos, turning, quarter, flip, index } = stateOf(shape);
        return (point, placed) => {
          const i = index.get(point) ?? 0;
          if (turn && turning[i]) rotateDot(pos, i, turn, (turn.axis === "row" ? quarter[i] : flip) * turn.sign * eased, placed);
          else {
            placed.x = pos[i * 3];
            placed.y = pos[i * 3 + 1];
            placed.z = pos[i * 3 + 2];
          }
        };
      });
    },
  };
}

const SCAN_WIDTH = 1.75;
const SCAN_REST_OPACITY = 0.5;
const SCAN_SWELL = 0.35;

function readScene(): Scene {
  const loop: MoveLoop = { at: 0, rested: 0 };
  return {
    advance(dt, { v }) {
      runMoveLoop(loop, dt * v.rate, Math.max(0.05, v.duration), Math.max(0, v.gap));
    },
    draw(ctx, frame) {
      const half = SCAN_WIDTH / 2;
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        const mid = -half + loop.at * (steps + half * 2);
        return (p, out) => {
          const w = waveAt(p.step, mid, half);
          holdStill(p, out);
          out.size = 1 + SCAN_SWELL * w;
          out.dim = SCAN_REST_OPACITY + (1 - SCAN_REST_OPACITY) * w;
        };
      });
    },
  };
}

const RISE_SENT_OPACITY = 0.3;

function transferScene(): Scene {
  const loop: MoveLoop = { at: 0, rested: 0 };
  return {
    advance(dt, { v }) {
      runMoveLoop(loop, dt * v.rate, Math.max(0.05, v.duration), Math.max(0, v.gap));
    },
    draw(ctx, frame) {
      const { v } = frame;
      const push = Math.max(0, v.lift);
      const sink = Math.min(0.9, Math.max(0, v.depth));
      const half = Math.max(0.5, v.width) / 2;
      const down = v.down;
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        const mid = -half + loop.at * (steps + half * 2);
        return (p, out) => {
          // steps from the pole the wave sets off from: the bottom to upload, the top to download
          const d = p.step + (steps - 2 * p.step) * (1 - down);
          const w = waveAt(d, mid, half);
          scaleRing(1 + (push * (1 - down) - sink * down) * w, p, out);
          const sent = (1 - RISE_SENT_OPACITY) * w * (d / steps) ** 2;
          const sunk = (1 - TIDE_SUNK_OPACITY) * w * Math.min(1, sink * 4);
          out.size = 1 - sink * w * down;
          out.dim = 1 - sent * (1 - down) - sunk * down;
        };
      });
    },
  };
}

const SWEEP_TRAIL = 3;
const SWEEP_LEAD = 0.5;
const SWEEP_REST_OPACITY = 0.45;
const SWEEP_SWELL = 0.3;

// the spiral reads its angle off the step, so the sweep winds down its arms
function aroundOf({ pattern, steps, rows }: GlobeShape, { x, z, step }: GlobePoint) {
  if (pattern === "fibonacci") return step / (steps - rows);
  return Math.atan2(z, x) / (Math.PI * 2);
}

function searchScene(): Scene {
  let head = 0;
  return {
    advance(dt, { v }) {
      head = (((head - (dt * v.rate * v.dir) / Math.max(0.05, v.duration)) % 1) + 1) % 1;
    },
    draw(ctx, frame) {
      // mid-flip the trail shows on both sides, so it never jumps
      const left = Math.min(1, Math.max(0, (1 + frame.v.dir) / 2));
      drawGlobe(ctx, frame, radiusOf(frame), (shape) => {
        const cols = shape.rows * 2;
        const lit = (behind: number) => {
          const c = (((behind % 1) + 1) % 1) * cols;
          if (c <= SWEEP_TRAIL) return 1 - c / SWEEP_TRAIL;
          return Math.max(0, 1 - (cols - c) / SWEEP_LEAD);
        };
        return (point, out) => {
          const a = aroundOf(shape, point);
          const w = lit(a - head) * left + lit(head - a) * (1 - left);
          holdStill(point, out);
          out.size = 1 + SWEEP_SWELL * w;
          out.dim = SWEEP_REST_OPACITY + (1 - SWEEP_REST_OPACITY) * w;
        };
      });
    },
  };
}

const COMPACT_WIDTH = 2;
const COMPACT_SQUEEZE = 0.7;
const COMPACT_HOLD = 0.15;

function compactScene(): Scene {
  const loop: MoveLoop = { at: 0, rested: 0 };
  return {
    advance(dt, { v }) {
      runMoveLoop(loop, dt * v.rate, Math.max(0.05, v.duration), Math.max(0, v.gap));
    },
    draw(ctx, frame) {
      const half = COMPACT_WIDTH / 2;
      const at = loop.at;
      const squeeze = easeInOut(Math.min(1, at / COMPACT_SQUEEZE));
      const release = easeOut(Math.max(0, (at - COMPACT_SQUEEZE - COMPACT_HOLD) / (1 - COMPACT_SQUEEZE - COMPACT_HOLD)));
      const sink = Math.min(0.9, Math.max(0, frame.v.depth)) * (1 - release);
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        const mid = -half + squeeze * (steps / 2 + half);
        return (p, out) => {
          // steps from the nearer pole, so the two waves mirror and overlap into one waist
          const w = waveAt(Math.min(p.step, steps - p.step), mid, half);
          const s = 1 - sink * w;
          scaleRing(s, p, out);
          out.size = s;
          out.dim = 1 - (1 - TIDE_SUNK_OPACITY) * w * Math.min(1, sink * 4);
        };
      });
    },
  };
}

const SWARM_WIDTH = 1.5;
const SWARM_MAX = 4;

function parallelScene(): Scene {
  let travel = 0;
  return {
    advance(dt, { v }) {
      travel = (travel + (dt * v.rate) / Math.max(0.05, v.duration)) % 1;
    },
    draw(ctx, frame) {
      const { v } = frame;
      const push = Math.max(0, v.lift);
      const sink = Math.min(0.9, Math.max(0, v.depth));
      const half = SWARM_WIDTH / 2;
      const count = Math.min(SWARM_MAX, Math.max(1, v.waves));
      drawGlobe(ctx, frame, radiusOf(frame), ({ steps }) => {
        const span = steps + half * 2;
        const mids: number[] = [];
        for (let k = 0; k < Math.ceil(count); k++) mids.push(-half + ((travel + k / count) % 1) * span);
        return (p, out) => {
          let s = 1;
          let sunk = 0;
          // waves alternate pulling in and pushing out, so neighbours read apart
          for (let k = 0; k < mids.length; k++) {
            const w = waveAt(p.step, mids[k], half) * Math.min(1, count - k);
            if (k % 2) s += push * w;
            else {
              s -= sink * w;
              sunk += w;
            }
          }
          scaleRing(s, p, out);
          out.size = Math.min(1, s);
          out.dim = 1 - (1 - TIDE_SUNK_OPACITY) * Math.min(1, sunk) * Math.min(1, sink * 4);
        };
      });
    },
  };
}

const SCENES: Record<DotGlobeAnimation, () => Scene> = {
  think: thinkScene,
  ponder: ponderScene,
  process: processScene,
  work: workScene,
  reason: reasonScene,
  read: readScene,
  transfer: transferScene,
  search: searchScene,
  compact: compactScene,
  parallel: parallelScene,
};

// every scene faded by its mix glide, so switching animation cross-fades; a hidden scene holds its clock
function scene(): Scene {
  const live = ANIMATIONS.map((name) => ({ key: `mix_${name}`, scene: SCENES[name]() }));
  return {
    advance(dt, frame) {
      for (const { key, scene } of live) if (frame.v[key] > 0) scene.advance(dt, frame);
    },
    draw(ctx, frame) {
      const { v } = frame;
      const alpha = v.alpha;
      for (const { key, scene } of live) {
        if (v[key] <= 0) continue;
        v.alpha = alpha * v[key];
        scene.draw(ctx, frame);
      }
      v.alpha = alpha;
    },
  };
}
