import type { Point, SceneElement, TextFont } from "./types";

export type Sticker = {
  id: string;
  name: string;
  elements: SceneElement[];
};

export type StickerGroup = {
  id: string;
  label: string;
  stickers: Sticker[];
};

type Shape = {
  stroke?: string;
  fill?: string;
  fillStyle?: SceneElement["fillStyle"];
  strokeWidth?: number;
  roughness?: number;
  opacity?: number;
  instrument?: SceneElement["instrument"];
  seed?: number;
};

let serial = 1;

function draw(points: Point[], shape: Shape = {}): SceneElement {
  return {
    id: `sticker-${serial}`,
    type: "draw",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    points,
    stroke: shape.stroke ?? "#2a2622",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: shape.strokeWidth ?? 2,
    roughness: shape.roughness ?? 1.15,
    opacity: shape.opacity ?? 1,
    seed: shape.seed ?? serial++,
    instrument: shape.instrument ?? "pen",
  };
}

function shape(
  type: "rect" | "ellipse" | "diamond",
  x: number,
  y: number,
  width: number,
  height: number,
  extra: Shape = {},
): SceneElement {
  return {
    id: `sticker-${serial}`,
    type,
    x,
    y,
    width,
    height,
    stroke: extra.stroke ?? "#2a2622",
    fill: extra.fill ?? "transparent",
    fillStyle: extra.fillStyle ?? "none",
    strokeWidth: extra.strokeWidth ?? 2,
    roughness: extra.roughness ?? 1.2,
    opacity: extra.opacity ?? 1,
    seed: extra.seed ?? serial++,
    instrument: extra.instrument ?? "pen",
  };
}

function line(x0: number, y0: number, x1: number, y1: number, extra: Shape = {}): SceneElement {
  return {
    id: `sticker-${serial}`,
    type: "line",
    x: Math.min(x0, x1),
    y: Math.min(y0, y1),
    width: Math.abs(x1 - x0),
    height: Math.abs(y1 - y0),
    points: [
      { x: x0, y: y0 },
      { x: x1, y: y1 },
    ],
    stroke: extra.stroke ?? "#2a2622",
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: extra.strokeWidth ?? 2,
    roughness: extra.roughness ?? 0.8,
    opacity: extra.opacity ?? 1,
    seed: extra.seed ?? serial++,
    instrument: extra.instrument ?? "pen",
  };
}

function label(
  text: string,
  x: number,
  y: number,
  fontSize: number,
  font: TextFont,
  stroke: string,
): SceneElement {
  return {
    id: `sticker-${serial}`,
    type: "text",
    x,
    y,
    width: fontSize * text.length,
    height: fontSize * 1.35,
    text,
    fontSize,
    font,
    stroke,
    fill: "transparent",
    fillStyle: "none",
    strokeWidth: 1.6,
    roughness: 0.4,
    opacity: 1,
    seed: serial++,
    instrument: "pen",
  };
}

function starLines(cx: number, cy: number, radius: number, extra: Shape = {}): SceneElement[] {
  const points: Point[] = [];
  for (let index = 0; index < 5; index += 1) {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / 5;
    points.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius });
  }
  const order = [0, 2, 4, 1, 3];
  return order.map((corner, index) => {
    const next = points[order[(index + 1) % order.length]];
    const current = points[corner];
    return line(current.x, current.y, next.x, next.y, extra);
  });
}

function heart(cx: number, cy: number, scale: number): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= 36; index += 1) {
    const t = (index / 36) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    points.push({ x: cx + x * scale, y: cy - y * scale });
  }
  return points;
}

function crescent(): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= 24; index += 1) {
    const t = Math.PI * 0.2 + (index / 24) * Math.PI * 1.35;
    points.push({ x: 34 + Math.cos(t) * 28, y: 40 + Math.sin(t) * 28 });
  }
  for (let index = 24; index >= 0; index -= 1) {
    const t = Math.PI * 0.42 + (index / 24) * Math.PI * 1.05;
    points.push({ x: 46 + Math.cos(t) * 22, y: 40 + Math.sin(t) * 22 });
  }
  points.push({ ...points[0] });
  return points;
}

function leaf(): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= 20; index += 1) {
    const t = index / 20;
    points.push({ x: 16 + t * 70, y: 58 - Math.sin(t * Math.PI) * 34 });
  }
  for (let index = 20; index >= 0; index -= 1) {
    const t = index / 20;
    points.push({ x: 16 + t * 70, y: 58 + Math.sin(t * Math.PI) * 16 });
  }
  points.push({ ...points[0] });
  return points;
}

const cinnabar = "#c44536";
const indigo = "#2c4a6e";
const ochre = "#c48a2a";
const green = "#3e6b4f";

function arc(cx: number, cy: number, radius: number, start: number, end: number, steps = 12): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= steps; index += 1) {
    const t = start + ((end - start) * index) / steps;
    points.push({ x: cx + Math.cos(t) * radius, y: cy + Math.sin(t) * radius });
  }
  return points;
}

const peri = "#6667ab";

/** Crisp closed or open outline: a rough curve through densified points, so corners stay sharp and fills work. */
function blob(points: Point[], extra: Shape = {}): SceneElement {
  const dense: Point[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index];
    const b = points[index + 1];
    const steps = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 5));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    }
  }
  dense.push({ ...points[points.length - 1] });
  const xs = dense.map((point) => point.x);
  const ys = dense.map((point) => point.y);
  const filled = extra.fill !== undefined && extra.fill !== "transparent";
  return {
    id: `sticker-${serial}`,
    type: "line",
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
    points: dense,
    stroke: extra.stroke ?? "#2a2622",
    fill: filled ? (extra.fill as string) : "transparent",
    fillStyle: filled ? (extra.fillStyle ?? "solid") : "none",
    strokeWidth: extra.strokeWidth ?? 2,
    roughness: extra.roughness ?? 0.7,
    opacity: extra.opacity ?? 1,
    seed: extra.seed ?? serial++,
    instrument: extra.instrument ?? "pen",
  };
}

/** Four-point "AI" sparkle, closed. */
function sparkle(cx: number, cy: number, radius: number, pinch = 0.26): Point[] {
  const points: Point[] = [];
  for (let index = 0; index <= 8; index += 1) {
    const angle = -Math.PI / 2 + (index * Math.PI) / 4;
    const r = index % 2 === 0 ? radius : radius * pinch;
    points.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
  }
  return points;
}

function poly(...coords: number[]): Point[] {
  const points: Point[] = [];
  for (let index = 0; index + 1 < coords.length; index += 2) points.push({ x: coords[index], y: coords[index + 1] });
  return points;
}

function arrow(x0: number, y0: number, x1: number, y1: number, extra: Shape = {}): SceneElement[] {
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const size = 8;
  return [
    line(x0, y0, x1, y1, extra),
    line(x1, y1, x1 - Math.cos(angle - 0.5) * size, y1 - Math.sin(angle - 0.5) * size, extra),
    line(x1, y1, x1 - Math.cos(angle + 0.5) * size, y1 - Math.sin(angle + 0.5) * size, extra),
  ];
}

function cloud(x: number, y: number, w: number, h: number): Point[] {
  const points: Point[] = [];
  const bumps = [
    [0.18, 0.62, 0.2, Math.PI * 0.5, Math.PI * 1.45],
    [0.36, 0.36, 0.22, Math.PI * 1.05, Math.PI * 1.85],
    [0.64, 0.34, 0.24, Math.PI * 1.2, Math.PI * 2.0],
    [0.83, 0.6, 0.18, Math.PI * 1.5, Math.PI * 2.5],
  ];
  for (const [bx, by, br, start, end] of bumps) {
    points.push(...arc(x + bx * w, y + by * h, br * w, start, end, 8));
  }
  points.push({ ...points[0] });
  return points;
}

export const STICKER_GROUPS: StickerGroup[] = [
  {
    id: "tech",
    label: "科技",
    stickers: [
      {
        id: "tech-robot",
        name: "机器人",
        elements: [
          shape("rect", 30, 18, 40, 30, { stroke: indigo, roughness: 1.05, seed: 201 }),
          line(50, 18, 50, 6, { stroke: indigo, strokeWidth: 1.8, seed: 202 }),
          shape("ellipse", 44, 0, 12, 10, { stroke: ochre, fill: ochre, fillStyle: "solid", roughness: 0.8, seed: 203 }),
          shape("ellipse", 38, 28, 8, 8, { stroke: indigo, fill: indigo, fillStyle: "solid", seed: 204 }),
          shape("ellipse", 54, 28, 8, 8, { stroke: indigo, fill: indigo, fillStyle: "solid", seed: 205 }),
          shape("rect", 22, 54, 56, 34, { stroke: indigo, roughness: 1.05, seed: 206 }),
          line(22, 66, 8, 80, { stroke: indigo, seed: 207 }),
          line(78, 66, 92, 80, { stroke: indigo, seed: 208 }),
        ],
      },
      {
        id: "tech-brain",
        name: "大脑",
        elements: [
          shape("ellipse", 16, 14, 68, 70, { stroke: cinnabar, roughness: 1.2, seed: 211 }),
          draw(arc(50, 48, 24, -1.1, 1.1, 10), { stroke: cinnabar, strokeWidth: 1.6, seed: 212 }),
          draw(arc(42, 40, 16, -2.2, -0.4, 8), { stroke: cinnabar, strokeWidth: 1.6, seed: 213 }),
          line(50, 22, 50, 76, { stroke: cinnabar, strokeWidth: 1.4, seed: 214 }),
        ],
      },
      {
        id: "tech-net",
        name: "神经网络",
        elements: [
          line(24, 28, 50, 18, { stroke: indigo, seed: 221 }),
          line(76, 28, 50, 18, { stroke: indigo, seed: 222 }),
          line(24, 28, 50, 70, { stroke: indigo, seed: 223 }),
          line(76, 28, 50, 70, { stroke: indigo, seed: 224 }),
          line(24, 70, 50, 70, { stroke: indigo, seed: 225 }),
          line(76, 70, 50, 70, { stroke: indigo, seed: 226 }),
          shape("ellipse", 40, 8, 20, 20, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 227 }),
          shape("ellipse", 12, 20, 20, 20, { stroke: indigo, fill: "#f7f1e6", fillStyle: "solid", seed: 228 }),
          shape("ellipse", 68, 20, 20, 20, { stroke: indigo, fill: "#f7f1e6", fillStyle: "solid", seed: 229 }),
          shape("ellipse", 40, 60, 20, 20, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 230 }),
          shape("ellipse", 12, 62, 18, 18, { stroke: indigo, fill: "#f7f1e6", fillStyle: "solid", seed: 231 }),
          shape("ellipse", 70, 62, 18, 18, { stroke: indigo, fill: "#f7f1e6", fillStyle: "solid", seed: 232 }),
        ],
      },
      {
        id: "tech-chip",
        name: "芯片",
        elements: [
          shape("rect", 28, 28, 44, 44, { stroke: indigo, roughness: 0.9, seed: 241 }),
          shape("rect", 40, 40, 20, 20, { stroke: ochre, roughness: 0.8, seed: 242 }),
          ...[0, 1, 2].flatMap((index) => {
            const y = 36 + index * 12;
            return [
              line(16, y, 28, y, { stroke: indigo, strokeWidth: 1.6, seed: 243 + index }),
              line(72, y, 84, y, { stroke: indigo, strokeWidth: 1.6, seed: 246 + index }),
            ];
          }),
          ...[0, 1, 2].flatMap((index) => {
            const x = 36 + index * 12;
            return [
              line(x, 16, x, 28, { stroke: indigo, strokeWidth: 1.6, seed: 249 + index }),
              line(x, 72, x, 84, { stroke: indigo, strokeWidth: 1.6, seed: 252 + index }),
            ];
          }),
        ],
      },
      {
        id: "tech-model",
        name: "模型",
        elements: [
          shape("ellipse", 18, 8, 64, 22, { stroke: indigo, roughness: 1, seed: 261 }),
          shape("ellipse", 18, 34, 64, 22, { stroke: indigo, fill: indigo, fillStyle: "hachure", roughness: 1, seed: 262 }),
          shape("ellipse", 18, 60, 64, 22, { stroke: cinnabar, roughness: 1, seed: 263 }),
        ],
      },
      {
        id: "tech-data",
        name: "数据",
        elements: [
          shape("ellipse", 18, 10, 64, 22, { stroke: indigo, roughness: 1, seed: 271 }),
          line(18, 22, 18, 68, { stroke: indigo, seed: 272 }),
          line(82, 22, 82, 68, { stroke: indigo, seed: 273 }),
          shape("ellipse", 18, 56, 64, 22, { stroke: indigo, roughness: 1, seed: 274 }),
          draw(arc(50, 34, 22, 0.2, Math.PI - 0.2, 8), { stroke: ochre, strokeWidth: 1.5, seed: 275 }),
        ],
      },
      {
        id: "tech-train",
        name: "训练",
        elements: [
          draw(arc(50, 50, 30, 0.4, Math.PI * 1.7, 16), { stroke: green, strokeWidth: 2.2, seed: 281 }),
          line(74, 28, 86, 22, { stroke: green, strokeWidth: 2.2, seed: 282 }),
          line(74, 28, 70, 14, { stroke: green, strokeWidth: 2.2, seed: 283 }),
        ],
      },
      {
        id: "tech-infer",
        name: "推理",
        elements: [
          shape("rect", 6, 28, 34, 34, { stroke: indigo, roughness: 1, seed: 291 }),
          line(44, 45, 74, 45, { stroke: cinnabar, strokeWidth: 2.2, seed: 292 }),
          line(64, 35, 76, 45, { stroke: cinnabar, strokeWidth: 2.2, seed: 293 }),
          line(64, 55, 76, 45, { stroke: cinnabar, strokeWidth: 2.2, seed: 294 }),
          shape("diamond", 78, 30, 22, 30, { stroke: ochre, fill: ochre, fillStyle: "solid", roughness: 0.9, seed: 295 }),
        ],
      },
      {
        id: "tech-token",
        name: "令牌",
        elements: [
          shape("rect", 8, 28, 28, 40, { stroke: ochre, roughness: 1, seed: 301 }),
          shape("rect", 36, 22, 28, 40, { stroke: cinnabar, roughness: 1, seed: 302 }),
          shape("rect", 64, 28, 28, 40, { stroke: indigo, roughness: 1, seed: 303 }),
        ],
      },
      {
        id: "tech-eye",
        name: "视觉",
        elements: [
          shape("ellipse", 8, 30, 84, 40, { stroke: indigo, roughness: 1.1, seed: 311 }),
          shape("ellipse", 34, 36, 32, 28, { stroke: indigo, roughness: 1, seed: 312 }),
          shape("ellipse", 44, 44, 12, 12, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 313 }),
        ],
      },
      {
        id: "tech-voice",
        name: "语音",
        elements: [
          draw(arc(28, 50, 16, -1.2, 1.2, 8), { stroke: indigo, strokeWidth: 2, seed: 321 }),
          draw(arc(28, 50, 28, -1.2, 1.2, 10), { stroke: indigo, strokeWidth: 2, seed: 322 }),
          draw(arc(28, 50, 40, -1.1, 1.1, 12), { stroke: ochre, strokeWidth: 2, seed: 323 }),
        ],
      },
      {
        id: "tech-graph",
        name: "知识图谱",
        elements: [
          line(28, 28, 72, 24, { stroke: indigo, seed: 331 }),
          line(28, 28, 24, 72, { stroke: indigo, seed: 332 }),
          line(72, 24, 76, 70, { stroke: indigo, seed: 333 }),
          line(24, 72, 76, 70, { stroke: indigo, seed: 334 }),
          shape("ellipse", 16, 16, 20, 20, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 335 }),
          shape("ellipse", 64, 12, 20, 20, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 336 }),
          shape("ellipse", 12, 64, 20, 20, { stroke: indigo, fill: indigo, fillStyle: "solid", seed: 337 }),
          shape("ellipse", 66, 62, 20, 20, { stroke: green, fill: green, fillStyle: "solid", seed: 338 }),
        ],
      },
      {
        id: "tech-code",
        name: "代码",
        elements: [
          draw(
            [
              { x: 40, y: 18 },
              { x: 18, y: 48 },
              { x: 40, y: 78 },
            ],
            { stroke: indigo, strokeWidth: 2.4, seed: 341 },
          ),
          draw(
            [
              { x: 60, y: 18 },
              { x: 82, y: 48 },
              { x: 60, y: 78 },
            ],
            { stroke: indigo, strokeWidth: 2.4, seed: 342 },
          ),
          line(54, 24, 42, 74, { stroke: cinnabar, strokeWidth: 2, seed: 343 }),
        ],
      },
      {
        id: "tech-search",
        name: "搜索",
        elements: [
          shape("ellipse", 12, 12, 52, 52, { stroke: indigo, strokeWidth: 2.4, roughness: 1, seed: 351 }),
          line(56, 56, 84, 84, { stroke: ochre, strokeWidth: 3, seed: 352 }),
        ],
      },
      {
        id: "tech-server",
        name: "服务器",
        elements: [
          shape("rect", 22, 8, 56, 80, { stroke: indigo, roughness: 0.9, seed: 361 }),
          line(30, 28, 70, 28, { stroke: indigo, seed: 362 }),
          line(30, 48, 70, 48, { stroke: indigo, seed: 363 }),
          line(30, 68, 70, 68, { stroke: indigo, seed: 364 }),
          shape("ellipse", 60, 18, 8, 8, { stroke: green, fill: green, fillStyle: "solid", seed: 365 }),
          shape("ellipse", 60, 58, 8, 8, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 366 }),
        ],
      },
      {
        id: "tech-cloud",
        name: "算力",
        elements: [
          shape("ellipse", 8, 28, 40, 28, { stroke: indigo, roughness: 1, seed: 371 }),
          shape("ellipse", 26, 16, 46, 32, { stroke: indigo, roughness: 1, seed: 372 }),
          shape("ellipse", 52, 30, 38, 26, { stroke: indigo, roughness: 1, seed: 373 }),
          shape("rect", 40, 58, 22, 16, { stroke: ochre, roughness: 0.8, seed: 374 }),
        ],
      },
      {
        id: "tech-vector",
        name: "向量",
        elements: [
          line(16, 78, 78, 18, { stroke: cinnabar, strokeWidth: 2.2, seed: 381 }),
          line(60, 16, 80, 16, { stroke: cinnabar, strokeWidth: 2.2, seed: 382 }),
          line(80, 16, 80, 36, { stroke: cinnabar, strokeWidth: 2.2, seed: 383 }),
        ],
      },
      {
        id: "tech-lock",
        name: "安全",
        elements: [
          draw(arc(50, 36, 18, Math.PI, Math.PI * 2, 10), { stroke: indigo, strokeWidth: 2.2, seed: 391 }),
          line(32, 36, 32, 48, { stroke: indigo, strokeWidth: 2.2, seed: 392 }),
          line(68, 36, 68, 48, { stroke: indigo, strokeWidth: 2.2, seed: 393 }),
          shape("rect", 26, 48, 48, 36, { stroke: ochre, roughness: 1, seed: 394 }),
        ],
      },
      {
        id: "tech-prompt",
        name: "提示词",
        elements: [
          shape("rect", 14, 16, 72, 64, { stroke: indigo, roughness: 1, seed: 410 }),
          line(26, 34, 64, 34, { stroke: ochre, strokeWidth: 1.8, seed: 411 }),
          line(26, 48, 72, 48, { stroke: indigo, strokeWidth: 1.6, seed: 412 }),
          line(26, 62, 50, 62, { stroke: indigo, strokeWidth: 1.6, seed: 413 }),
          line(56, 56, 56, 70, { stroke: cinnabar, strokeWidth: 2.2, seed: 414 }),
        ],
      },
      {
        id: "tech-agent",
        name: "智能体",
        elements: [
          shape("ellipse", 32, 12, 36, 32, { stroke: indigo, roughness: 1, seed: 420 }),
          line(50, 12, 50, 2, { stroke: ochre, strokeWidth: 1.8, seed: 421 }),
          shape("ellipse", 44, 0, 12, 10, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 422 }),
          shape("rect", 30, 48, 40, 24, { stroke: indigo, roughness: 1, seed: 423 }),
          line(30, 58, 14, 72, { stroke: indigo, seed: 424 }),
          line(70, 58, 86, 72, { stroke: indigo, seed: 425 }),
          line(42, 72, 34, 92, { stroke: indigo, seed: 426 }),
          line(58, 72, 66, 92, { stroke: indigo, seed: 427 }),
        ],
      },
      {
        id: "tech-memory",
        name: "记忆",
        elements: [
          shape("rect", 22, 16, 56, 16, { stroke: indigo, roughness: 0.9, seed: 430 }),
          shape("rect", 16, 40, 68, 16, { stroke: ochre, roughness: 0.9, seed: 431 }),
          shape("rect", 22, 64, 56, 16, { stroke: cinnabar, roughness: 0.9, seed: 432 }),
        ],
      },
      {
        id: "tech-context",
        name: "上下文",
        elements: [
          shape("rect", 6, 22, 50, 60, { stroke: indigo, roughness: 1, seed: 440 }),
          shape("rect", 24, 12, 50, 60, { stroke: ochre, roughness: 1, seed: 441 }),
          shape("rect", 42, 28, 50, 60, { stroke: cinnabar, roughness: 1, seed: 442 }),
        ],
      },
      {
        id: "tech-tune",
        name: "微调",
        elements: [
          line(28, 14, 28, 86, { stroke: indigo, strokeWidth: 1.8, seed: 450 }),
          line(50, 14, 50, 86, { stroke: indigo, strokeWidth: 1.8, seed: 451 }),
          line(72, 14, 72, 86, { stroke: indigo, strokeWidth: 1.8, seed: 452 }),
          shape("ellipse", 20, 26, 16, 16, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 453 }),
          shape("ellipse", 42, 54, 16, 16, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 454 }),
          shape("ellipse", 64, 20, 16, 16, { stroke: green, fill: green, fillStyle: "solid", seed: 455 }),
        ],
      },
      {
        id: "tech-attention",
        name: "注意力",
        elements: [
          shape("ellipse", 28, 6, 44, 26, { stroke: ochre, fill: ochre, fillStyle: "hachure", roughness: 1, seed: 460 }),
          line(36, 32, 14, 88, { stroke: ochre, strokeWidth: 1.8, seed: 461 }),
          line(64, 32, 86, 88, { stroke: ochre, strokeWidth: 1.8, seed: 462 }),
          shape("ellipse", 38, 68, 24, 16, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 463 }),
        ],
      },
      {
        id: "tech-embed",
        name: "嵌入",
        elements: [
          ...[0, 1, 2].flatMap((row) =>
            [0, 1, 2].map((col) =>
              shape("ellipse", 8 + col * 16, 22 + row * 16, 10, 10, {
                stroke: indigo,
                fill: indigo,
                fillStyle: "solid",
                seed: 470 + row * 3 + col,
              }),
            ),
          ),
          line(62, 46, 90, 46, { stroke: cinnabar, strokeWidth: 2.2, seed: 479 }),
          line(78, 36, 92, 46, { stroke: cinnabar, strokeWidth: 2.2, seed: 480 }),
          line(78, 56, 92, 46, { stroke: cinnabar, strokeWidth: 2.2, seed: 481 }),
        ],
      },
      {
        id: "tech-generate",
        name: "生成",
        elements: [
          shape("rect", 22, 22, 56, 56, { stroke: indigo, roughness: 1, seed: 490 }),
          ...starLines(50, 50, 16, { stroke: ochre, strokeWidth: 1.8, seed: 491 }),
        ],
      },
      {
        id: "tech-open",
        name: "开源",
        elements: [
          shape("rect", 18, 42, 64, 40, { stroke: indigo, roughness: 1, seed: 500 }),
          line(18, 42, 8, 22, { stroke: ochre, strokeWidth: 2, seed: 501 }),
          line(82, 42, 92, 22, { stroke: ochre, strokeWidth: 2, seed: 502 }),
          line(8, 22, 92, 22, { stroke: ochre, strokeWidth: 2, seed: 503 }),
        ],
      },
      {
        id: "tech-align",
        name: "对齐",
        elements: [
          line(14, 28, 86, 28, { stroke: indigo, seed: 510 }),
          line(14, 72, 86, 72, { stroke: indigo, seed: 511 }),
          line(50, 12, 50, 88, { stroke: cinnabar, strokeWidth: 2, seed: 512 }),
          line(26, 28, 44, 46, { stroke: ochre, seed: 513 }),
          line(74, 28, 56, 46, { stroke: ochre, seed: 514 }),
          line(26, 72, 44, 54, { stroke: ochre, seed: 515 }),
          line(74, 72, 56, 54, { stroke: ochre, seed: 516 }),
        ],
      },
      {
        id: "tech-modal",
        name: "多模态",
        elements: [
          shape("ellipse", 4, 36, 30, 20, { stroke: indigo, seed: 520 }),
          shape("ellipse", 12, 40, 12, 12, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 521 }),
          draw(arc(52, 48, 12, -1.2, 1.2, 8), { stroke: ochre, strokeWidth: 2, seed: 522 }),
          draw(arc(52, 48, 20, -1.1, 1.1, 8), { stroke: ochre, strokeWidth: 1.6, seed: 523 }),
          line(76, 32, 94, 32, { stroke: green, seed: 524 }),
          line(76, 46, 94, 46, { stroke: green, seed: 525 }),
          line(76, 60, 90, 60, { stroke: green, seed: 526 }),
        ],
      },
      {
        id: "tech-dataset",
        name: "数据集",
        elements: [
          shape("rect", 12, 12, 76, 76, { stroke: indigo, roughness: 0.9, seed: 530 }),
          line(12, 36, 88, 36, { stroke: indigo, strokeWidth: 1.4, seed: 531 }),
          line(12, 60, 88, 60, { stroke: indigo, strokeWidth: 1.4, seed: 532 }),
          line(38, 12, 38, 88, { stroke: indigo, strokeWidth: 1.4, seed: 533 }),
          line(62, 12, 62, 88, { stroke: indigo, strokeWidth: 1.4, seed: 534 }),
          shape("ellipse", 20, 20, 10, 10, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 535 }),
          shape("ellipse", 46, 44, 10, 10, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 536 }),
          shape("ellipse", 70, 68, 10, 10, { stroke: green, fill: green, fillStyle: "solid", seed: 537 }),
        ],
      },
      {
        id: "tech-chat",
        name: "对话",
        elements: [
          shape("rect", 4, 8, 54, 34, { stroke: indigo, roughness: 1, seed: 540 }),
          shape("rect", 40, 50, 56, 34, { stroke: cinnabar, roughness: 1, seed: 541 }),
        ],
      },
      {
        id: "tech-user",
        name: "用户",
        elements: [
          shape("ellipse", 30, 6, 40, 40, { stroke: indigo, roughness: 1, seed: 550 }),
          draw(arc(50, 96, 38, Math.PI * 1.08, Math.PI * 1.92, 12), { stroke: indigo, strokeWidth: 2.2, seed: 551 }),
        ],
      },
      {
        id: "tech-keyboard",
        name: "键盘",
        elements: [
          shape("rect", 6, 28, 88, 44, { stroke: indigo, roughness: 0.9, seed: 560 }),
          ...[0, 1].flatMap((row) =>
            [0, 1, 2].map((col) =>
              shape("rect", 16 + col * 24, 36 + row * 16, 16, 10, {
                stroke: ochre,
                roughness: 0.6,
                seed: 561 + row * 3 + col,
              }),
            ),
          ),
        ],
      },
      {
        id: "tech-screen",
        name: "屏幕",
        elements: [
          shape("rect", 10, 8, 80, 54, { stroke: indigo, roughness: 0.9, seed: 580 }),
          line(36, 62, 64, 62, { stroke: indigo, seed: 581 }),
          line(36, 62, 28, 80, { stroke: indigo, seed: 582 }),
          line(64, 62, 72, 80, { stroke: indigo, seed: 583 }),
          line(22, 80, 78, 80, { stroke: indigo, seed: 584 }),
          line(22, 24, 72, 24, { stroke: ochre, strokeWidth: 1.6, seed: 585 }),
          line(22, 38, 56, 38, { stroke: cinnabar, strokeWidth: 1.6, seed: 586 }),
        ],
      },
    ],
  },
  {
    id: "ai",
    label: "AI",
    stickers: [
      {
        id: "ai-sparkle",
        name: "AI 闪光",
        elements: [
          blob(sparkle(42, 54, 36), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 2, seed: 2001 }),
          blob(sparkle(80, 20, 14), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.6, seed: 2002 }),
          blob(sparkle(82, 74, 8), { stroke: peri, strokeWidth: 1.6, seed: 2003 }),
        ],
      },
      {
        id: "ai-badge",
        name: "AI 徽章",
        elements: [
          shape("rect", 10, 26, 80, 48, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 1, seed: 2011 }),
          label("AI", 30, 30, 34, "hand", "#151515"),
          blob(sparkle(86, 24, 9), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.4, seed: 2012 }),
        ],
      },
      {
        id: "ai-thinking",
        name: "思考中",
        elements: [
          shape("ellipse", 14, 10, 76, 52, { stroke: indigo, roughness: 1.1, seed: 2021 }),
          shape("ellipse", 32, 32, 9, 9, { stroke: peri, fill: peri, fillStyle: "solid", seed: 2022 }),
          shape("ellipse", 47, 32, 9, 9, { stroke: peri, fill: peri, fillStyle: "solid", opacity: 0.7, seed: 2023 }),
          shape("ellipse", 62, 32, 9, 9, { stroke: peri, fill: peri, fillStyle: "solid", opacity: 0.4, seed: 2024 }),
          shape("ellipse", 20, 66, 12, 10, { stroke: indigo, roughness: 1, seed: 2025 }),
          shape("ellipse", 10, 82, 7, 6, { stroke: indigo, roughness: 1, seed: 2026 }),
        ],
      },
      {
        id: "ai-generating",
        name: "生成中",
        elements: [
          shape("rect", 8, 40, 84, 20, { stroke: indigo, roughness: 0.9, seed: 2031 }),
          shape("rect", 12, 44, 50, 12, { stroke: peri, fill: peri, fillStyle: "solid", roughness: 0.7, seed: 2032 }),
          label("生成中", 14, 12, 18, "hand", indigo),
          blob(sparkle(84, 20, 9), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.4, seed: 2033 }),
        ],
      },
      {
        id: "ai-send",
        name: "发送提示词",
        elements: [
          shape("rect", 6, 30, 88, 40, { stroke: indigo, roughness: 1, seed: 2041 }),
          line(16, 44, 52, 44, { stroke: indigo, strokeWidth: 1.6, seed: 2042 }),
          line(16, 56, 40, 56, { stroke: indigo, strokeWidth: 1.6, seed: 2043 }),
          shape("ellipse", 64, 36, 26, 28, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 0.8, seed: 2044 }),
          ...arrow(77, 58, 77, 42, { stroke: "#151515", strokeWidth: 2.2, seed: 2045 }),
        ],
      },
      {
        id: "ai-wand",
        name: "魔法棒",
        elements: [
          line(14, 88, 60, 42, { stroke: indigo, strokeWidth: 4, roughness: 0.6, seed: 2051 }),
          line(54, 48, 60, 42, { stroke: ochre, strokeWidth: 5, roughness: 0.4, seed: 2052 }),
          blob(sparkle(72, 28, 20), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.6, seed: 2053 }),
          blob(sparkle(40, 18, 8), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.2, seed: 2054 }),
          blob(sparkle(90, 58, 7), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.2, seed: 2055 }),
        ],
      },
      {
        id: "ai-hallucination",
        name: "幻觉",
        elements: [
          blob(cloud(8, 14, 84, 60), { stroke: peri, fill: peri, fillStyle: "hachure", strokeWidth: 2, seed: 2061 }),
          label("?", 42, 28, 34, "hand", cinnabar),
          blob(sparkle(18, 84, 7), { stroke: ochre, strokeWidth: 1.4, seed: 2062 }),
          blob(sparkle(84, 84, 5), { stroke: ochre, strokeWidth: 1.4, seed: 2063 }),
        ],
      },
      {
        id: "ai-gpu",
        name: "显卡",
        elements: [
          shape("rect", 6, 24, 88, 46, { stroke: indigo, roughness: 1, seed: 2071 }),
          shape("ellipse", 16, 30, 32, 32, { stroke: indigo, fill: peri, fillStyle: "hachure", seed: 2072 }),
          shape("ellipse", 52, 30, 32, 32, { stroke: indigo, fill: peri, fillStyle: "hachure", seed: 2073 }),
          line(32, 34, 32, 58, { stroke: indigo, strokeWidth: 1.4, seed: 2074 }),
          line(20, 46, 44, 46, { stroke: indigo, strokeWidth: 1.4, seed: 2075 }),
          line(68, 34, 68, 58, { stroke: indigo, strokeWidth: 1.4, seed: 2076 }),
          line(56, 46, 80, 46, { stroke: indigo, strokeWidth: 1.4, seed: 2077 }),
          shape("rect", 18, 70, 56, 8, { stroke: ochre, fill: ochre, fillStyle: "solid", roughness: 0.6, seed: 2078 }),
        ],
      },
      {
        id: "ai-datacenter",
        name: "算力机房",
        elements: [
          ...[0, 1, 2].flatMap((index) => {
            const x = 8 + index * 30;
            return [
              shape("rect", x, 14, 24, 74, { stroke: indigo, roughness: 0.9, seed: 2081 + index * 5 }),
              line(x + 4, 30, x + 20, 30, { stroke: indigo, strokeWidth: 1.2, seed: 2082 + index * 5 }),
              line(x + 4, 46, x + 20, 46, { stroke: indigo, strokeWidth: 1.2, seed: 2083 + index * 5 }),
              line(x + 4, 62, x + 20, 62, { stroke: indigo, strokeWidth: 1.2, seed: 2084 + index * 5 }),
              shape("ellipse", x + 5, 20, 5, 5, {
                stroke: index === 1 ? cinnabar : green,
                fill: index === 1 ? cinnabar : green,
                fillStyle: "solid",
                seed: 2085 + index * 5,
              }),
            ];
          }),
        ],
      },
      {
        id: "ai-loss",
        name: "损失曲线",
        elements: [
          line(14, 10, 14, 86, { stroke: indigo, seed: 2101 }),
          line(14, 86, 94, 86, { stroke: indigo, seed: 2102 }),
          draw(
            Array.from({ length: 16 }, (_, index) => {
              const t = index / 15;
              return { x: 18 + t * 72, y: 18 + 60 * (1 - Math.exp(-t * 4)) + Math.sin(index * 2.3) * 2.5 };
            }),
            { stroke: cinnabar, strokeWidth: 2.2, seed: 2103 },
          ),
          label("loss", 56, 10, 16, "hand", indigo),
        ],
      },
      {
        id: "ai-temperature",
        name: "温度",
        elements: [
          shape("rect", 40, 8, 20, 62, { stroke: indigo, roughness: 0.9, seed: 2111 }),
          shape("ellipse", 32, 62, 36, 32, { stroke: indigo, fill: cinnabar, fillStyle: "solid", roughness: 0.9, seed: 2112 }),
          shape("rect", 46, 34, 8, 32, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", roughness: 0.5, seed: 2113 }),
          line(62, 20, 72, 20, { stroke: indigo, strokeWidth: 1.4, seed: 2114 }),
          line(62, 34, 72, 34, { stroke: indigo, strokeWidth: 1.4, seed: 2115 }),
          line(62, 48, 72, 48, { stroke: indigo, strokeWidth: 1.4, seed: 2116 }),
          label("0.7", 74, 28, 14, "hand", peri),
        ],
      },
      {
        id: "ai-knob",
        name: "参数旋钮",
        elements: [
          shape("ellipse", 20, 22, 60, 60, { stroke: indigo, roughness: 1, seed: 2121 }),
          shape("ellipse", 32, 34, 36, 36, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 1, seed: 2122 }),
          line(50, 52, 66, 36, { stroke: cinnabar, strokeWidth: 2.6, seed: 2123 }),
          ...[-2.4, -1.6, -0.8, 0, 0.8].map((angle, index) =>
            line(
              50 + Math.cos(angle - Math.PI / 2) * 36,
              52 + Math.sin(angle - Math.PI / 2) * 36,
              50 + Math.cos(angle - Math.PI / 2) * 44,
              52 + Math.sin(angle - Math.PI / 2) * 44,
              { stroke: indigo, strokeWidth: 1.4, seed: 2124 + index },
            ),
          ),
        ],
      },
      {
        id: "ai-transformer",
        name: "层层堆叠",
        elements: [
          shape("rect", 18, 64, 64, 18, { stroke: indigo, roughness: 0.9, seed: 2131 }),
          shape("rect", 18, 38, 64, 18, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 0.9, seed: 2132 }),
          shape("rect", 18, 12, 64, 18, { stroke: indigo, roughness: 0.9, seed: 2133 }),
          ...arrow(50, 98, 50, 84, { stroke: ochre, strokeWidth: 1.8, seed: 2134 }),
          line(50, 64, 50, 56, { stroke: ochre, strokeWidth: 1.8, seed: 2137 }),
          line(50, 38, 50, 30, { stroke: ochre, strokeWidth: 1.8, seed: 2138 }),
          label("×N", 84, 34, 14, "hand", indigo),
        ],
      },
      {
        id: "ai-diffusion",
        name: "去噪出图",
        elements: [
          shape("rect", 4, 26, 36, 36, { stroke: indigo, roughness: 0.9, seed: 2141 }),
          ...Array.from({ length: 14 }, (_, index) =>
            shape("ellipse", 8 + ((index * 37) % 28), 30 + ((index * 23) % 28), 3, 3, {
              stroke: index % 3 ? indigo : peri,
              fill: index % 3 ? indigo : peri,
              fillStyle: "solid",
              roughness: 0.3,
              seed: 2142 + index,
            }),
          ),
          ...arrow(44, 44, 58, 44, { stroke: ochre, strokeWidth: 2, seed: 2160 }),
          shape("rect", 62, 26, 36, 36, { stroke: indigo, roughness: 0.9, seed: 2163 }),
          blob(poly(64, 60, 76, 44, 84, 52, 90, 42, 96, 60, 64, 60), { stroke: green, fill: green, fillStyle: "solid", strokeWidth: 1.4, seed: 2164 }),
          shape("ellipse", 84, 30, 8, 8, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 2165 }),
        ],
      },
      {
        id: "ai-txt2img",
        name: "文生图",
        elements: [
          shape("rect", 4, 22, 34, 44, { stroke: indigo, roughness: 1, seed: 2171 }),
          label("文", 10, 30, 22, "hand", indigo),
          ...arrow(42, 44, 56, 44, { stroke: peri, strokeWidth: 2, seed: 2172 }),
          shape("rect", 60, 22, 38, 44, { stroke: indigo, roughness: 1, seed: 2175 }),
          blob(poly(62, 64, 74, 46, 82, 56, 88, 48, 96, 64, 62, 64), { stroke: green, fill: green, fillStyle: "hachure", strokeWidth: 1.4, seed: 2176 }),
          shape("ellipse", 66, 28, 9, 9, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 2177 }),
        ],
      },
      {
        id: "ai-txt2video",
        name: "文生视频",
        elements: [
          shape("rect", 8, 20, 84, 60, { stroke: indigo, roughness: 1, seed: 2181 }),
          ...[0, 1, 2, 3, 4].flatMap((index) => [
            shape("rect", 14 + index * 16, 24, 8, 7, { stroke: indigo, fill: indigo, fillStyle: "solid", roughness: 0.4, seed: 2182 + index }),
            shape("rect", 14 + index * 16, 69, 8, 7, { stroke: indigo, fill: indigo, fillStyle: "solid", roughness: 0.4, seed: 2187 + index }),
          ]),
          blob(poly(42, 38, 62, 50, 42, 62, 42, 38), { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", strokeWidth: 1.6, seed: 2192 }),
          blob(sparkle(88, 14, 9), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.4, seed: 2193 }),
        ],
      },
      {
        id: "ai-wave",
        name: "AI 配音",
        elements: [
          ...[10, 22, 36, 26, 44, 30, 18, 38, 24, 12].map((height, index) =>
            line(10 + index * 9, 50 - height / 2 - 4, 10 + index * 9, 50 + height / 2 + 4, {
              stroke: index % 2 ? peri : indigo,
              strokeWidth: 3.2,
              roughness: 0.5,
              seed: 2201 + index,
            }),
          ),
        ],
      },
      {
        id: "ai-terminal",
        name: "终端",
        elements: [
          shape("rect", 6, 16, 88, 68, { stroke: "#151515", roughness: 0.9, seed: 2211 }),
          line(6, 30, 94, 30, { stroke: "#151515", strokeWidth: 1.6, seed: 2218 }),
          shape("ellipse", 12, 21, 6, 6, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 2212 }),
          shape("ellipse", 21, 21, 6, 6, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 2213 }),
          shape("ellipse", 30, 21, 6, 6, { stroke: green, fill: green, fillStyle: "solid", seed: 2214 }),
          line(16, 44, 26, 52, { stroke: green, strokeWidth: 2.4, seed: 2215 }),
          line(26, 52, 16, 60, { stroke: green, strokeWidth: 2.4, seed: 2216 }),
          line(32, 62, 48, 62, { stroke: peri, strokeWidth: 2.4, seed: 2217 }),
        ],
      },
      {
        id: "ai-plug",
        name: "接口插头",
        elements: [
          shape("rect", 30, 30, 40, 34, { stroke: indigo, fill: peri, fillStyle: "hachure", roughness: 1, seed: 2221 }),
          line(40, 30, 40, 12, { stroke: indigo, strokeWidth: 3, seed: 2222 }),
          line(60, 30, 60, 12, { stroke: indigo, strokeWidth: 3, seed: 2223 }),
          blob(poly(50, 64, 50, 76, 40, 86, 24, 88, 12, 82), { stroke: indigo, strokeWidth: 2.4, seed: 2224 }),
          label("API", 72, 64, 14, "hand", peri),
        ],
      },
      {
        id: "ai-connect",
        name: "工具连接",
        elements: [
          line(50, 50, 18, 20, { stroke: indigo, strokeWidth: 1.6, seed: 2231 }),
          line(50, 50, 84, 22, { stroke: indigo, strokeWidth: 1.6, seed: 2232 }),
          line(50, 50, 20, 82, { stroke: indigo, strokeWidth: 1.6, seed: 2233 }),
          line(50, 50, 82, 80, { stroke: indigo, strokeWidth: 1.6, seed: 2234 }),
          shape("ellipse", 34, 34, 32, 32, { stroke: peri, fill: peri, fillStyle: "solid", seed: 2235 }),
          blob(sparkle(50, 50, 9), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1, seed: 2236 }),
          shape("rect", 6, 8, 22, 20, { stroke: indigo, fill: indigo, fillStyle: "solid", seed: 2237 }),
          shape("ellipse", 74, 10, 22, 22, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 2238 }),
          shape("diamond", 8, 72, 24, 24, { stroke: green, fill: green, fillStyle: "solid", seed: 2239 }),
          shape("rect", 72, 70, 22, 20, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 2240 }),
        ],
      },
      {
        id: "ai-workflow",
        name: "工作流",
        elements: [
          shape("rect", 4, 38, 24, 24, { stroke: indigo, roughness: 1, seed: 2251 }),
          ...arrow(30, 50, 40, 50, { stroke: indigo, strokeWidth: 1.8, seed: 2252 }),
          shape("rect", 42, 38, 24, 24, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 1, seed: 2255 }),
          ...arrow(68, 50, 78, 50, { stroke: indigo, strokeWidth: 1.8, seed: 2256 }),
          shape("ellipse", 78, 38, 20, 24, { stroke: green, fill: green, fillStyle: "solid", roughness: 1, seed: 2259 }),
          blob(poly(54, 38, 54, 22, 16, 22, 16, 36), { stroke: ochre, strokeWidth: 1.6, seed: 2260 }),
          blob(sparkle(54, 50, 6), { stroke: "#151515", fill: "#151515", fillStyle: "solid", strokeWidth: 1, seed: 2261 }),
        ],
      },
      {
        id: "ai-rag",
        name: "查资料",
        elements: [
          blob(poly(8, 24, 30, 18, 46, 26, 46, 84, 30, 76, 8, 82, 8, 24), { stroke: indigo, strokeWidth: 2, seed: 2271 }),
          line(46, 26, 46, 84, { stroke: indigo, seed: 2272 }),
          line(16, 38, 36, 34, { stroke: indigo, strokeWidth: 1.2, seed: 2273 }),
          line(16, 50, 36, 46, { stroke: indigo, strokeWidth: 1.2, seed: 2274 }),
          line(16, 62, 32, 58, { stroke: ochre, strokeWidth: 2.4, seed: 2275 }),
          shape("ellipse", 52, 26, 34, 34, { stroke: peri, strokeWidth: 2.4, seed: 2276 }),
          line(80, 56, 94, 72, { stroke: peri, strokeWidth: 4, seed: 2277 }),
        ],
      },
      {
        id: "ai-cot",
        name: "思维链",
        elements: [
          shape("ellipse", 4, 40, 26, 20, { stroke: indigo, roughness: 1, seed: 2281 }),
          shape("ellipse", 22, 40, 26, 20, { stroke: peri, roughness: 1, strokeWidth: 2.4, seed: 2282 }),
          shape("ellipse", 40, 40, 26, 20, { stroke: indigo, roughness: 1, seed: 2283 }),
          shape("ellipse", 58, 40, 26, 20, { stroke: peri, roughness: 1, strokeWidth: 2.4, seed: 2284 }),
          blob(sparkle(90, 50, 9), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.4, seed: 2285 }),
          label("一步步", 26, 66, 16, "hand", indigo),
        ],
      },
      {
        id: "ai-loop",
        name: "自动循环",
        elements: [
          draw(arc(50, 50, 32, Math.PI * 0.15, Math.PI * 0.95, 14), { stroke: peri, strokeWidth: 2.4, seed: 2291 }),
          draw(arc(50, 50, 32, Math.PI * 1.15, Math.PI * 1.95, 14), { stroke: peri, strokeWidth: 2.4, seed: 2292 }),
          line(19, 58, 14, 46, { stroke: peri, strokeWidth: 2.4, seed: 2293 }),
          line(19, 58, 28, 50, { stroke: peri, strokeWidth: 2.4, seed: 2294 }),
          line(81, 42, 86, 54, { stroke: peri, strokeWidth: 2.4, seed: 2295 }),
          line(81, 42, 72, 50, { stroke: peri, strokeWidth: 2.4, seed: 2296 }),
          label("想", 36, 6, 14, "hand", indigo),
          label("做", 76, 60, 14, "hand", indigo),
          label("看", 6, 26, 14, "hand", indigo),
          blob(sparkle(50, 50, 11), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.4, seed: 2297 }),
        ],
      },
      {
        id: "ai-agents",
        name: "多智能体",
        elements: [
          ...[
            [8, 44, indigo],
            [38, 20, peri],
            [68, 44, cinnabar],
          ].flatMap(([x, y, color], index) => {
            const left = x as number;
            const top = y as number;
            const stroke = color as string;
            return [
              shape("rect", left, top, 26, 22, { stroke, roughness: 1, seed: 2301 + index * 5 }),
              shape("ellipse", left + 6, top + 8, 5, 5, { stroke, fill: stroke, fillStyle: "solid", seed: 2302 + index * 5 }),
              shape("ellipse", left + 15, top + 8, 5, 5, { stroke, fill: stroke, fillStyle: "solid", seed: 2303 + index * 5 }),
              line(left + 13, top, left + 13, top - 7, { stroke, strokeWidth: 1.4, seed: 2304 + index * 5 }),
              shape("rect", left + 4, top + 26, 18, 14, { stroke, roughness: 1, seed: 2305 + index * 5 }),
            ];
          }),
          line(34, 58, 68, 58, { stroke: ochre, strokeWidth: 1.4, seed: 2316 }),
          line(30, 46, 40, 36, { stroke: ochre, strokeWidth: 1.4, seed: 2317 }),
          line(64, 36, 72, 46, { stroke: ochre, strokeWidth: 1.4, seed: 2318 }),
        ],
      },
      {
        id: "ai-bot-happy",
        name: "开心机器人",
        elements: [
          shape("rect", 16, 22, 68, 58, { stroke: peri, roughness: 1, seed: 2321 }),
          line(50, 22, 50, 10, { stroke: peri, strokeWidth: 2, seed: 2322 }),
          blob(sparkle(50, 8, 7), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.2, seed: 2323 }),
          draw(arc(36, 46, 7, Math.PI * 1.1, Math.PI * 1.9, 6), { stroke: "#151515", strokeWidth: 2.6, seed: 2324 }),
          draw(arc(64, 46, 7, Math.PI * 1.1, Math.PI * 1.9, 6), { stroke: "#151515", strokeWidth: 2.6, seed: 2325 }),
          draw(arc(50, 56, 12, Math.PI * 0.15, Math.PI * 0.85, 8), { stroke: "#151515", strokeWidth: 2.2, seed: 2326 }),
          shape("ellipse", 20, 54, 10, 7, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", opacity: 0.5, seed: 2327 }),
          shape("ellipse", 70, 54, 10, 7, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", opacity: 0.5, seed: 2328 }),
          line(16, 50, 8, 50, { stroke: peri, strokeWidth: 3, seed: 2329 }),
          line(84, 50, 92, 50, { stroke: peri, strokeWidth: 3, seed: 2330 }),
        ],
      },
      {
        id: "ai-bot-down",
        name: "宕机机器人",
        elements: [
          shape("rect", 16, 22, 68, 58, { stroke: indigo, roughness: 1.3, seed: 2331 }),
          blob(poly(50, 22, 46, 14, 54, 8, 48, 2), { stroke: indigo, strokeWidth: 1.8, seed: 2332 }),
          line(30, 38, 42, 50, { stroke: "#151515", strokeWidth: 2.4, seed: 2333 }),
          line(42, 38, 30, 50, { stroke: "#151515", strokeWidth: 2.4, seed: 2334 }),
          line(58, 38, 70, 50, { stroke: "#151515", strokeWidth: 2.4, seed: 2335 }),
          line(70, 38, 58, 50, { stroke: "#151515", strokeWidth: 2.4, seed: 2336 }),
          blob(poly(36, 66, 42, 62, 48, 66, 54, 62, 60, 66, 66, 62), { stroke: "#151515", strokeWidth: 2, seed: 2337 }),
          label("503", 62, 84, 13, "hand", cinnabar),
        ],
      },
      {
        id: "ai-cowork",
        name: "人机协作",
        elements: [
          shape("ellipse", 10, 18, 24, 24, { stroke: indigo, roughness: 1, seed: 2341 }),
          draw(arc(22, 74, 20, Math.PI, Math.PI * 2, 10), { stroke: indigo, strokeWidth: 2, seed: 2342 }),
          shape("rect", 66, 18, 26, 24, { stroke: peri, roughness: 1, seed: 2343 }),
          shape("ellipse", 71, 26, 5, 5, { stroke: peri, fill: peri, fillStyle: "solid", seed: 2344 }),
          shape("ellipse", 82, 26, 5, 5, { stroke: peri, fill: peri, fillStyle: "solid", seed: 2345 }),
          shape("rect", 62, 54, 34, 20, { stroke: peri, roughness: 1, seed: 2346 }),
          blob(heart(50, 40, 0.7), { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", strokeWidth: 1.4, seed: 2347 }),
          line(38, 62, 62, 62, { stroke: ochre, strokeWidth: 1.6, seed: 2348 }),
        ],
      },
      {
        id: "ai-shield",
        name: "安全护栏",
        elements: [
          blob(poly(50, 8, 84, 20, 82, 52, 50, 92, 18, 52, 16, 20, 50, 8), { stroke: indigo, fill: peri, fillStyle: "hachure", strokeWidth: 2.2, seed: 2351 }),
          line(34, 50, 46, 62, { stroke: green, strokeWidth: 3, seed: 2352 }),
          line(46, 62, 68, 36, { stroke: green, strokeWidth: 3, seed: 2353 }),
        ],
      },
      {
        id: "ai-eval",
        name: "评测打分",
        elements: [
          shape("rect", 14, 8, 72, 84, { stroke: indigo, roughness: 1, seed: 2361 }),
          ...[0, 1, 2].flatMap((index) => {
            const y = 26 + index * 20;
            const ok = index !== 1;
            return [
              ok
                ? blob(poly(22, y, 26, y + 5, 34, y - 5), { stroke: green, strokeWidth: 2.4, seed: 2362 + index * 3 })
                : line(23, y - 4, 32, y + 5, { stroke: cinnabar, strokeWidth: 2.4, seed: 2362 + index * 3 }),
              ok ? line(40, y, 76, y, { stroke: indigo, strokeWidth: 1.4, seed: 2363 + index * 3 }) : line(32, y - 4, 23, y + 5, { stroke: cinnabar, strokeWidth: 2.4, seed: 2363 + index * 3 }),
              ...(ok ? [] : [line(40, y, 70, y, { stroke: indigo, strokeWidth: 1.4, seed: 2364 + index * 3 })]),
            ];
          }),
          label("8/10", 52, 72, 16, "hand", cinnabar),
        ],
      },
      {
        id: "ai-cursor",
        name: "AI 光标",
        elements: [
          blob(poly(22, 14, 22, 78, 38, 64, 50, 88, 60, 83, 48, 60, 70, 58, 22, 14), { stroke: "#151515", strokeWidth: 2.2, seed: 2371 }),
          blob(sparkle(76, 24, 16), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.6, seed: 2372 }),
          blob(sparkle(88, 50, 7), { stroke: ochre, fill: ochre, fillStyle: "solid", strokeWidth: 1.2, seed: 2373 }),
        ],
      },
      {
        id: "ai-reply",
        name: "一问一答",
        elements: [
          shape("rect", 32, 8, 62, 28, { stroke: indigo, roughness: 1, seed: 2381 }),
          line(42, 22, 82, 22, { stroke: indigo, strokeWidth: 1.4, seed: 2382 }),
          shape("rect", 6, 46, 70, 44, { stroke: peri, fill: peri, fillStyle: "hachure", roughness: 1, seed: 2383 }),
          blob(sparkle(18, 58, 7), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.2, seed: 2384 }),
          line(30, 58, 66, 58, { stroke: indigo, strokeWidth: 1.4, seed: 2385 }),
          line(16, 70, 66, 70, { stroke: indigo, strokeWidth: 1.4, seed: 2386 }),
          line(16, 80, 48, 80, { stroke: indigo, strokeWidth: 1.4, seed: 2387 }),
        ],
      },
      {
        id: "ai-brainchip",
        name: "电子脑",
        elements: [
          draw(arc(46, 50, 32, Math.PI * 0.5, Math.PI * 1.5, 14), { stroke: cinnabar, strokeWidth: 2.2, seed: 2391 }),
          draw(arc(40, 38, 12, Math.PI * 1.1, Math.PI * 1.9, 6), { stroke: cinnabar, strokeWidth: 1.6, seed: 2392 }),
          draw(arc(36, 62, 12, Math.PI * 0.6, Math.PI * 1.4, 6), { stroke: cinnabar, strokeWidth: 1.6, seed: 2393 }),
          line(46, 18, 46, 82, { stroke: indigo, strokeWidth: 1.6, seed: 2394 }),
          ...[
            [46, 30, 70, 30, 70, 22],
            [46, 50, 82, 50],
            [46, 70, 66, 70, 66, 80],
          ].flatMap((coords, index) => [
            blob(poly(...coords), { stroke: indigo, strokeWidth: 1.6, seed: 2395 + index * 2 }),
            shape("ellipse", coords[coords.length - 2] - 4, coords[coords.length - 1] - 4, 8, 8, {
              stroke: peri,
              fill: peri,
              fillStyle: "solid",
              seed: 2396 + index * 2,
            }),
          ]),
        ],
      },
      {
        id: "ai-idea",
        name: "灵感",
        elements: [
          draw(arc(50, 40, 26, Math.PI * 0.7, Math.PI * 2.3, 18), { stroke: ochre, strokeWidth: 2.2, seed: 2401 }),
          line(40, 62, 40, 74, { stroke: ochre, strokeWidth: 2, seed: 2402 }),
          line(60, 62, 60, 74, { stroke: ochre, strokeWidth: 2, seed: 2403 }),
          line(40, 74, 60, 74, { stroke: indigo, strokeWidth: 2, seed: 2404 }),
          line(42, 82, 58, 82, { stroke: indigo, strokeWidth: 2, seed: 2405 }),
          blob(sparkle(50, 40, 13), { stroke: peri, fill: peri, fillStyle: "solid", strokeWidth: 1.4, seed: 2406 }),
          line(12, 20, 20, 26, { stroke: ochre, strokeWidth: 1.6, seed: 2407 }),
          line(88, 20, 80, 26, { stroke: ochre, strokeWidth: 1.6, seed: 2408 }),
          line(6, 44, 16, 44, { stroke: ochre, strokeWidth: 1.6, seed: 2409 }),
          line(94, 44, 84, 44, { stroke: ochre, strokeWidth: 1.6, seed: 2410 }),
        ],
      },
      {
        id: "ai-key",
        name: "API 密钥",
        elements: [
          shape("ellipse", 6, 30, 36, 36, { stroke: ochre, fill: ochre, fillStyle: "hachure", strokeWidth: 2.2, seed: 2411 }),
          shape("ellipse", 17, 41, 14, 14, { stroke: ochre, seed: 2412 }),
          line(42, 48, 92, 48, { stroke: ochre, strokeWidth: 3, seed: 2413 }),
          line(80, 48, 80, 62, { stroke: ochre, strokeWidth: 3, seed: 2414 }),
          line(68, 48, 68, 58, { stroke: ochre, strokeWidth: 3, seed: 2415 }),
          label("sk-•••", 46, 18, 13, "hand", indigo),
        ],
      },
      {
        id: "ai-vibe",
        name: "Vibe Coding",
        elements: [
          label("</>", 10, 26, 34, "hand", indigo),
          blob(heart(78, 36, 0.85), { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", strokeWidth: 1.4, seed: 2421 }),
          draw(
            Array.from({ length: 20 }, (_, index) => ({ x: 10 + index * 4.2, y: 80 + Math.sin(index * 0.9) * 6 })),
            { stroke: peri, strokeWidth: 2.2, seed: 2422 },
          ),
        ],
      },
      {
        id: "ai-prompt-note",
        name: "提示词便签",
        elements: [
          blob(poly(10, 10, 90, 10, 90, 72, 72, 90, 10, 90, 10, 10), { stroke: "#151515", fill: ochre, fillStyle: "hachure", strokeWidth: 2, seed: 2431 }),
          blob(poly(72, 90, 72, 72, 90, 72), { stroke: "#151515", strokeWidth: 1.6, seed: 2432 }),
          label("提示词", 18, 18, 18, "hand", "#151515"),
          line(18, 52, 74, 52, { stroke: "#151515", strokeWidth: 1.2, seed: 2433 }),
          line(18, 64, 60, 64, { stroke: "#151515", strokeWidth: 1.2, seed: 2434 }),
        ],
      },
      {
        id: "ai-spinner",
        name: "加载中",
        elements: [
          ...Array.from({ length: 8 }, (_, index) => {
            const angle = (index / 8) * Math.PI * 2 - Math.PI / 2;
            return shape("ellipse", 44 + Math.cos(angle) * 30, 44 + Math.sin(angle) * 30, 12, 12, {
              stroke: peri,
              fill: peri,
              fillStyle: "solid",
              opacity: 0.25 + (index / 7) * 0.75,
              seed: 2441 + index,
            });
          }),
        ],
      },
      {
        id: "ai-context-full",
        name: "上下文爆了",
        elements: [
          shape("rect", 8, 28, 84, 26, { stroke: indigo, roughness: 0.9, seed: 2451 }),
          shape("rect", 12, 32, 76, 18, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", roughness: 0.6, seed: 2452 }),
          label("100%", 34, 62, 18, "hand", cinnabar),
          line(92, 22, 98, 14, { stroke: cinnabar, strokeWidth: 2, seed: 2453 }),
          line(94, 40, 100, 40, { stroke: cinnabar, strokeWidth: 2, seed: 2454 }),
          line(92, 58, 98, 66, { stroke: cinnabar, strokeWidth: 2, seed: 2455 }),
        ],
      },
    ],
  },
  {
    id: "marks",
    label: "标记",
    stickers: [
      { id: "star", name: "星星", elements: starLines(48, 48, 36, { stroke: ochre, strokeWidth: 2.2, seed: 11 }) },
      { id: "heart", name: "心", elements: [draw(heart(48, 58, 2.15), { stroke: cinnabar, strokeWidth: 2.2, seed: 12 })] },
      {
        id: "check",
        name: "对勾",
        elements: [draw([{ x: 18, y: 48 }, { x: 38, y: 70 }, { x: 82, y: 24 }], { stroke: green, strokeWidth: 3.2, seed: 13 })],
      },
      {
        id: "cross",
        name: "叉",
        elements: [
          line(24, 24, 76, 76, { stroke: cinnabar, strokeWidth: 2.6, seed: 14 }),
          line(76, 24, 24, 76, { stroke: cinnabar, strokeWidth: 2.6, seed: 15 }),
        ],
      },
      { id: "spark", name: "火花", elements: starLines(40, 40, 22, { stroke: ochre, strokeWidth: 1.8, seed: 16 }) },
      {
        id: "bang",
        name: "感叹",
        elements: [
          line(48, 14, 48, 58, { stroke: cinnabar, strokeWidth: 3, seed: 17 }),
          shape("ellipse", 42, 68, 14, 14, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 18 }),
        ],
      },
      {
        id: "ring",
        name: "圆圈",
        elements: [shape("ellipse", 8, 8, 84, 84, { stroke: indigo, strokeWidth: 2.4, roughness: 1.15, seed: 19 })],
      },
    ],
  },
  {
    id: "seals",
    label: "印章",
    stickers: [
      {
        id: "read",
        name: "阅",
        elements: [
          shape("ellipse", 4, 4, 92, 92, { stroke: cinnabar, strokeWidth: 2.6, roughness: 1.35, seed: 21 }),
          label("阅", 30, 26, 40, "hand", cinnabar),
        ],
      },
      {
        id: "yes",
        name: "可",
        elements: [
          shape("ellipse", 4, 4, 92, 92, { stroke: cinnabar, strokeWidth: 2.6, roughness: 1.35, seed: 22 }),
          label("可", 30, 26, 40, "hand", cinnabar),
        ],
      },
      {
        id: "good",
        name: "好",
        elements: [
          shape("rect", 8, 8, 84, 84, { stroke: cinnabar, strokeWidth: 2.6, roughness: 1.2, seed: 23 }),
          label("好", 26, 26, 40, "hand", cinnabar),
        ],
      },
    ],
  },
  {
    id: "weather",
    label: "天气",
    stickers: [
      {
        id: "sun",
        name: "太阳",
        elements: [
          shape("ellipse", 28, 28, 40, 40, { stroke: ochre, fill: ochre, fillStyle: "solid", roughness: 0.8, seed: 31 }),
          ...[0, 45, 90, 135, 180, 225, 270, 315].map((degree, index) => {
            const angle = (degree * Math.PI) / 180;
            const near = 36;
            const far = 50;
            return line(
              48 + Math.cos(angle) * near,
              48 + Math.sin(angle) * near,
              48 + Math.cos(angle) * far,
              48 + Math.sin(angle) * far,
              { stroke: ochre, strokeWidth: 2, seed: 32 + index },
            );
          }),
        ],
      },
      {
        id: "cloud",
        name: "云",
        elements: [
          shape("ellipse", 8, 36, 46, 32, { stroke: indigo, roughness: 1.1, seed: 41 }),
          shape("ellipse", 28, 22, 50, 36, { stroke: indigo, roughness: 1.1, seed: 42 }),
          shape("ellipse", 52, 38, 42, 28, { stroke: indigo, roughness: 1.1, seed: 43 }),
        ],
      },
      {
        id: "rain",
        name: "雨",
        elements: [
          shape("ellipse", 10, 16, 44, 30, { stroke: indigo, roughness: 1, seed: 51 }),
          shape("ellipse", 32, 8, 48, 32, { stroke: indigo, roughness: 1, seed: 52 }),
          line(28, 58, 22, 78, { stroke: indigo, strokeWidth: 1.8, seed: 53 }),
          line(48, 58, 42, 80, { stroke: indigo, strokeWidth: 1.8, seed: 54 }),
          line(66, 56, 60, 76, { stroke: indigo, strokeWidth: 1.8, seed: 55 }),
        ],
      },
      { id: "moon", name: "月", elements: [draw(crescent(), { stroke: indigo, strokeWidth: 2, seed: 61 })] },
    ],
  },
  {
    id: "notes",
    label: "框记",
    stickers: [
      {
        id: "bubble",
        name: "对话",
        elements: [
          shape("rect", 4, 4, 108, 64, { stroke: indigo, roughness: 1.1, seed: 71 }),
          draw(
            [
              { x: 28, y: 68 },
              { x: 24, y: 92 },
              { x: 52, y: 68 },
            ],
            { stroke: indigo, strokeWidth: 2, seed: 72 },
          ),
        ],
      },
      {
        id: "note",
        name: "便签",
        elements: [
          shape("rect", 4, 4, 108, 84, {
            stroke: ochre,
            fill: ochre,
            fillStyle: "hachure",
            roughness: 1,
            seed: 73,
          }),
          label("记", 38, 22, 36, "hand", "#8c4a32"),
        ],
      },
      {
        id: "tape",
        name: "胶带",
        elements: [
          shape("rect", 0, 18, 148, 26, {
            stroke: ochre,
            fill: ochre,
            fillStyle: "solid",
            strokeWidth: 1.2,
            roughness: 0.7,
            opacity: 0.72,
            seed: 74,
          }),
        ],
      },
    ],
  },
  {
    id: "plants",
    label: "花草",
    stickers: [
      {
        id: "flower",
        name: "花",
        elements: [
          shape("ellipse", 30, 4, 28, 28, { stroke: cinnabar, roughness: 1.3, seed: 81 }),
          shape("ellipse", 58, 26, 28, 28, { stroke: cinnabar, roughness: 1.3, seed: 82 }),
          shape("ellipse", 46, 56, 28, 28, { stroke: cinnabar, roughness: 1.3, seed: 83 }),
          shape("ellipse", 16, 50, 28, 28, { stroke: cinnabar, roughness: 1.3, seed: 84 }),
          shape("ellipse", 8, 22, 28, 28, { stroke: cinnabar, roughness: 1.3, seed: 85 }),
          shape("ellipse", 34, 30, 22, 22, {
            stroke: ochre,
            fill: ochre,
            fillStyle: "solid",
            roughness: 0.9,
            seed: 86,
          }),
        ],
      },
      {
        id: "leaf",
        name: "叶",
        elements: [
          draw(leaf(), { stroke: green, strokeWidth: 2, seed: 91 }),
          line(20, 58, 82, 46, { stroke: green, strokeWidth: 1.4, seed: 92 }),
        ],
      },
      {
        id: "tree",
        name: "树",
        elements: [
          shape("ellipse", 18, 8, 64, 52, { stroke: green, roughness: 1.2, seed: 601 }),
          line(50, 52, 50, 92, { stroke: ochre, strokeWidth: 2.4, seed: 602 }),
          line(50, 70, 30, 58, { stroke: ochre, strokeWidth: 1.6, seed: 603 }),
          line(50, 74, 72, 60, { stroke: ochre, strokeWidth: 1.6, seed: 604 }),
        ],
      },
    ],
  },
  {
    id: "explain",
    label: "讲解",
    stickers: [
      {
        id: "bulb",
        name: "灯泡",
        elements: [
          shape("ellipse", 28, 6, 44, 48, { stroke: ochre, fill: ochre, fillStyle: "hachure", roughness: 1, seed: 610 }),
          line(40, 54, 60, 54, { stroke: indigo, strokeWidth: 1.8, seed: 611 }),
          line(42, 62, 58, 62, { stroke: indigo, strokeWidth: 1.8, seed: 612 }),
          line(44, 70, 56, 70, { stroke: indigo, strokeWidth: 1.8, seed: 613 }),
          line(50, 22, 50, 40, { stroke: cinnabar, strokeWidth: 1.6, seed: 614 }),
        ],
      },
      {
        id: "ask",
        name: "问号",
        elements: [
          shape("ellipse", 8, 8, 84, 84, { stroke: indigo, strokeWidth: 2.2, roughness: 1.1, seed: 620 }),
          label("?", 34, 18, 52, "hand", cinnabar),
        ],
      },
      {
        id: "book",
        name: "书",
        elements: [
          shape("rect", 8, 14, 40, 70, { stroke: indigo, roughness: 1, seed: 630 }),
          shape("rect", 48, 14, 44, 70, { stroke: ochre, roughness: 1, seed: 631 }),
          line(48, 14, 48, 84, { stroke: cinnabar, strokeWidth: 2, seed: 632 }),
          line(18, 32, 38, 32, { stroke: indigo, strokeWidth: 1.4, seed: 633 }),
          line(58, 32, 82, 32, { stroke: ochre, strokeWidth: 1.4, seed: 634 }),
        ],
      },
      {
        id: "rise",
        name: "上升",
        elements: [
          line(16, 84, 16, 12, { stroke: indigo, strokeWidth: 1.8, seed: 640 }),
          line(16, 84, 90, 84, { stroke: indigo, strokeWidth: 1.8, seed: 641 }),
          line(22, 70, 40, 52, { stroke: cinnabar, strokeWidth: 2.2, seed: 642 }),
          line(40, 52, 58, 58, { stroke: cinnabar, strokeWidth: 2.2, seed: 643 }),
          line(58, 58, 84, 22, { stroke: cinnabar, strokeWidth: 2.2, seed: 644 }),
        ],
      },
      {
        id: "bars",
        name: "柱状",
        elements: [
          line(12, 86, 90, 86, { stroke: indigo, strokeWidth: 1.8, seed: 650 }),
          shape("rect", 20, 52, 16, 34, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 651 }),
          shape("rect", 42, 32, 16, 54, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 652 }),
          shape("rect", 64, 16, 16, 70, { stroke: green, fill: green, fillStyle: "solid", seed: 653 }),
        ],
      },
      {
        id: "clock",
        name: "时钟",
        elements: [
          shape("ellipse", 10, 10, 80, 80, { stroke: indigo, strokeWidth: 2.2, roughness: 1, seed: 660 }),
          line(50, 50, 50, 24, { stroke: cinnabar, strokeWidth: 2, seed: 661 }),
          line(50, 50, 70, 58, { stroke: ochre, strokeWidth: 2, seed: 662 }),
        ],
      },
      {
        id: "warn",
        name: "注意",
        elements: [
          line(50, 8, 10, 84, { stroke: ochre, strokeWidth: 2.4, seed: 670 }),
          line(50, 8, 90, 84, { stroke: ochre, strokeWidth: 2.4, seed: 671 }),
          line(10, 84, 90, 84, { stroke: ochre, strokeWidth: 2.4, seed: 672 }),
          line(50, 36, 50, 60, { stroke: cinnabar, strokeWidth: 2.4, seed: 673 }),
          shape("ellipse", 45, 68, 10, 10, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 674 }),
        ],
      },
      {
        id: "globe",
        name: "地球",
        elements: [
          shape("ellipse", 8, 8, 84, 84, { stroke: indigo, strokeWidth: 2, roughness: 1, seed: 680 }),
          draw(arc(50, 50, 28, -1.3, 1.3, 10), { stroke: green, strokeWidth: 1.6, seed: 681 }),
          line(14, 50, 86, 50, { stroke: green, strokeWidth: 1.6, seed: 682 }),
          line(50, 12, 50, 88, { stroke: green, strokeWidth: 1.4, seed: 683 }),
        ],
      },
      {
        id: "speaker",
        name: "讲者",
        elements: [
          shape("ellipse", 18, 6, 28, 28, { stroke: indigo, roughness: 1, seed: 690 }),
          line(32, 34, 32, 62, { stroke: indigo, strokeWidth: 2, seed: 691 }),
          line(32, 44, 14, 56, { stroke: indigo, seed: 692 }),
          line(32, 44, 52, 40, { stroke: indigo, seed: 693 }),
          line(32, 62, 18, 88, { stroke: indigo, seed: 694 }),
          line(32, 62, 48, 88, { stroke: indigo, seed: 695 }),
          shape("rect", 58, 28, 16, 28, { stroke: cinnabar, roughness: 0.9, seed: 696 }),
          shape("ellipse", 56, 22, 20, 14, { stroke: cinnabar, seed: 697 }),
        ],
      },
      {
        id: "think",
        name: "思考",
        elements: [
          shape("ellipse", 22, 6, 70, 52, { stroke: indigo, roughness: 1.1, seed: 700 }),
          shape("ellipse", 18, 58, 14, 12, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 701 }),
          shape("ellipse", 8, 74, 10, 8, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 702 }),
          line(40, 24, 68, 24, { stroke: cinnabar, strokeWidth: 1.6, seed: 703 }),
          line(40, 38, 62, 38, { stroke: cinnabar, strokeWidth: 1.6, seed: 704 }),
        ],
      },
      {
        id: "handup",
        name: "举手",
        elements: [
          shape("ellipse", 36, 4, 28, 28, { stroke: indigo, seed: 710 }),
          line(50, 32, 50, 70, { stroke: indigo, strokeWidth: 2.2, seed: 711 }),
          line(50, 44, 24, 8, { stroke: cinnabar, strokeWidth: 2.2, seed: 712 }),
          line(50, 48, 78, 62, { stroke: indigo, seed: 713 }),
          line(50, 70, 32, 94, { stroke: indigo, seed: 714 }),
          line(50, 70, 68, 94, { stroke: indigo, seed: 715 }),
        ],
      },
      {
        id: "target",
        name: "目标",
        elements: [
          shape("ellipse", 6, 6, 88, 88, { stroke: indigo, strokeWidth: 2, seed: 720 }),
          shape("ellipse", 22, 22, 56, 56, { stroke: ochre, strokeWidth: 2, seed: 721 }),
          shape("ellipse", 38, 38, 24, 24, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 722 }),
        ],
      },
      {
        id: "steps",
        name: "步骤",
        elements: [
          shape("ellipse", 4, 30, 28, 28, { stroke: ochre, fill: ochre, fillStyle: "solid", seed: 730 }),
          shape("ellipse", 36, 30, 28, 28, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 731 }),
          shape("ellipse", 68, 30, 28, 28, { stroke: green, fill: green, fillStyle: "solid", seed: 732 }),
          line(32, 44, 36, 44, { stroke: indigo, strokeWidth: 2, seed: 733 }),
          line(64, 44, 68, 44, { stroke: indigo, strokeWidth: 2, seed: 734 }),
          label("1", 10, 32, 20, "hand", "#f7f1e6"),
          label("2", 42, 32, 20, "hand", "#f7f1e6"),
          label("3", 74, 32, 20, "hand", "#f7f1e6"),
        ],
      },
      {
        id: "arrow-right",
        name: "向右",
        elements: [
          line(8, 48, 70, 48, { stroke: cinnabar, strokeWidth: 2.6, seed: 740 }),
          line(58, 30, 88, 48, { stroke: cinnabar, strokeWidth: 2.6, seed: 741 }),
          line(58, 66, 88, 48, { stroke: cinnabar, strokeWidth: 2.6, seed: 742 }),
        ],
      },
      {
        id: "loop",
        name: "循环",
        elements: [
          draw(arc(50, 52, 30, 0.6, Math.PI * 2.15, 16), { stroke: green, strokeWidth: 2.4, seed: 750 }),
          line(74, 28, 88, 18, { stroke: green, strokeWidth: 2.2, seed: 751 }),
          line(74, 28, 64, 16, { stroke: green, strokeWidth: 2.2, seed: 752 }),
        ],
      },
      {
        id: "fork",
        name: "分叉",
        elements: [
          line(16, 50, 48, 50, { stroke: indigo, strokeWidth: 2.2, seed: 760 }),
          line(48, 50, 84, 22, { stroke: ochre, strokeWidth: 2.2, seed: 761 }),
          line(48, 50, 84, 78, { stroke: cinnabar, strokeWidth: 2.2, seed: 762 }),
          line(72, 14, 88, 20, { stroke: ochre, strokeWidth: 2, seed: 763 }),
          line(80, 32, 88, 20, { stroke: ochre, strokeWidth: 2, seed: 764 }),
          line(72, 86, 88, 80, { stroke: cinnabar, strokeWidth: 2, seed: 765 }),
          line(80, 68, 88, 80, { stroke: cinnabar, strokeWidth: 2, seed: 766 }),
        ],
      },
      {
        id: "link",
        name: "链接",
        elements: [
          shape("ellipse", 8, 28, 40, 28, { stroke: indigo, strokeWidth: 2.4, roughness: 0.8, seed: 770 }),
          shape("ellipse", 48, 44, 40, 28, { stroke: ochre, strokeWidth: 2.4, roughness: 0.8, seed: 771 }),
        ],
      },
      {
        id: "play",
        name: "播放",
        elements: [
          shape("ellipse", 6, 6, 88, 88, { stroke: indigo, strokeWidth: 2, seed: 780 }),
          line(38, 28, 38, 72, { stroke: cinnabar, strokeWidth: 2.4, seed: 781 }),
          line(38, 28, 70, 50, { stroke: cinnabar, strokeWidth: 2.4, seed: 782 }),
          line(38, 72, 70, 50, { stroke: cinnabar, strokeWidth: 2.4, seed: 783 }),
        ],
      },
      {
        id: "camera",
        name: "相机",
        elements: [
          shape("rect", 8, 28, 84, 54, { stroke: indigo, roughness: 1, seed: 790 }),
          shape("rect", 28, 16, 28, 14, { stroke: indigo, roughness: 0.9, seed: 791 }),
          shape("ellipse", 32, 38, 36, 32, { stroke: ochre, strokeWidth: 2, seed: 792 }),
          shape("ellipse", 42, 48, 14, 12, { stroke: cinnabar, fill: cinnabar, fillStyle: "solid", seed: 793 }),
        ],
      },
      {
        id: "cup",
        name: "奖杯",
        elements: [
          shape("rect", 28, 10, 44, 36, { stroke: ochre, roughness: 1, seed: 800 }),
          draw(arc(22, 28, 14, -1.2, 1.2, 8), { stroke: ochre, strokeWidth: 2, seed: 801 }),
          draw(arc(78, 28, 14, Math.PI - 1.2, Math.PI + 1.2, 8), { stroke: ochre, strokeWidth: 2, seed: 802 }),
          line(50, 46, 50, 68, { stroke: ochre, strokeWidth: 2, seed: 803 }),
          shape("rect", 30, 68, 40, 10, { stroke: cinnabar, roughness: 0.8, seed: 804 }),
          line(24, 86, 76, 86, { stroke: cinnabar, strokeWidth: 2, seed: 805 }),
        ],
      },
    ],
  },
];

const imported = new Map<string, Sticker>();

export function registerImported(groups: { stickers: Sticker[] }[]) {
  for (const group of groups) {
    for (const sticker of group.stickers) imported.set(sticker.id, sticker);
  }
}

export function stickerById(id: string) {
  for (const group of STICKER_GROUPS) {
    const sticker = group.stickers.find((item) => item.id === id);
    if (sticker) return sticker;
  }
  return imported.get(id) ?? null;
}
