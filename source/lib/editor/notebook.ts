import { download } from "./download";
// 笔记本：every page printed on one shared sheet size (the largest page
// decides) and bound one of several ways (see NOTEBOOK_KINDS). Two outputs:
//   - a long PNG with all pages stacked, the draft hidden inside it;
//   - a single HTML file that flips like a notebook, the draft hidden inside it.
// Either file can be dropped back into 纸间 to keep editing.

import { htmlDocScript, embedInPng } from "./embed";
import { loadSceneFonts } from "./font";
import { elementBounds, elementsBounds } from "./geometry";
import { isDarkSheet } from "./palette";
import { primeImages, renderScene } from "./render";
import { notebookViewerHtml } from "./notebook-viewer";
import type { SketchEngine } from "./engine";
import type { Box, SceneElement } from "./types";

type NotePage = { box: Box; elements: SceneElement[] };

export type Notebook = {
  pages: NotePage[];
  width: number;
  height: number;
};

export type NotebookKind = "coil-top" | "coil-left" | "binder" | "pad" | "book";
export type NotebookFormat = "html" | "png" | "both";

export const NOTEBOOK_KINDS: { id: NotebookKind; label: string; note: string }[] = [
  { id: "coil-top", label: "顶部线圈", note: "往上翻，像速写本" },
  { id: "coil-left", label: "侧边线圈", note: "往左翻，像笔记本" },
  { id: "binder", label: "活页夹", note: "大圆环，往左翻" },
  { id: "pad", label: "拍纸本", note: "顶上一条胶，往上翻" },
  { id: "book", label: "精装书", note: "左右两页摊开着看" },
];

export function isNotebookKind(value: unknown): value is NotebookKind {
  return NOTEBOOK_KINDS.some((kind) => kind.id === value);
}

function kindLabel(kind: NotebookKind) {
  return NOTEBOOK_KINDS.find((item) => item.id === kind)?.label ?? "笔记本";
}

type Edge = "top" | "left" | "none";

function edgeOf(kind: NotebookKind): Edge {
  if (kind === "coil-top" || kind === "pad") return "top";
  if (kind === "book") return "none";
  return "left";
}

/** How far the binding reaches outside the sheet, in world units. */
function reachOf(kind: NotebookKind) {
  if (kind === "coil-top" || kind === "coil-left") return 17;
  if (kind === "binder") return 29;
  if (kind === "pad") return 6;
  return 0;
}

/**
 * Run `draw` in the binding edge's own frame: x runs along the edge
 * (length L), y points into the sheet, negative y is outside it.
 */
function alongEdge(
  ctx: CanvasRenderingContext2D,
  kind: NotebookKind,
  left: number,
  top: number,
  width: number,
  height: number,
  draw: (length: number) => void,
) {
  const edge = edgeOf(kind);
  if (edge === "none") return;
  ctx.save();
  if (edge === "top") {
    ctx.translate(left, top);
    draw(width);
  } else {
    ctx.translate(left, top + height);
    ctx.rotate(-Math.PI / 2);
    draw(height);
  }
  ctx.restore();
}

const FREE_MIN = 720;
const FREE_PAD = 64;

function inBox(point: { x: number; y: number }, box: Box) {
  return point.x >= box.x && point.x <= box.x + box.width && point.y >= box.y && point.y <= box.y + box.height;
}

function centerOf(element: SceneElement) {
  const bounds = elementBounds(element);
  return { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
}

/** Collect the pages, each with the strokes that live on it, at one shared size. */
export function collectNotebook(engine: SketchEngine): Notebook | null {
  const placed = engine.placedPages();
  const elements = engine.elements;
  let pages: NotePage[];
  if (placed.length) {
    pages = placed.map((page) => ({
      box: page.box,
      elements: elements.filter((element) => inBox(centerOf(element), page.box)),
    }));
  } else {
    const bounds = elementsBounds(elements);
    if (!bounds) return null;
    const width = Math.max(FREE_MIN, bounds.width + FREE_PAD * 2);
    const height = Math.max(FREE_MIN * 0.75, bounds.height + FREE_PAD * 2);
    pages = [
      {
        box: {
          x: bounds.x + bounds.width / 2 - width / 2,
          y: bounds.y + bounds.height / 2 - height / 2,
          width,
          height,
        },
        elements,
      },
    ];
  }
  const width = Math.max(...pages.map((page) => page.box.width));
  const height = Math.max(...pages.map((page) => page.box.height));
  return { pages, width, height };
}

/** World units → pixels so the longer side lands near `target`. */
function scaleFor(book: Notebook, target: number) {
  return Math.min(3, target / Math.max(book.width, book.height));
}

/** Coil geometry, in pixels, for a sheet `width` px wide printed at `u` px per unit. */
export function coilSpec(width: number, unit: number) {
  const count = Math.min(42, Math.max(5, Math.round(width / (48 * unit))));
  const pitch = (width - 70 * unit) / (count - 1);
  const span = (count - 1) * pitch;
  const start = (width - span) / 2;
  return {
    xs: Array.from({ length: count }, (_, index) => start + index * pitch),
    holeY: 15 * unit,
    holeRx: 4.2 * unit,
    holeRy: 5.2 * unit,
    above: 17 * unit,
    below: 23 * unit,
    unit,
  };
}

function drawHoles(ctx: CanvasRenderingContext2D, width: number, unit: number, dark: boolean) {
  const spec = coilSpec(width, unit);
  ctx.save();
  for (const x of spec.xs) {
    // a soft rim pressed into the paper, then the hole itself cut clean through
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.ellipse(x, spec.holeY + 0.6 * unit, spec.holeRx + 1.2 * unit, spec.holeRy + 1.2 * unit, 0, 0, Math.PI * 2);
    ctx.fillStyle = dark ? "rgba(0,0,0,0.45)" : "rgba(80,60,40,0.22)";
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.ellipse(x, spec.holeY, spec.holeRx, spec.holeRy, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#000";
    ctx.fill();
    // the cut wall of the paper, darker along the top of the hole
    ctx.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, spec.holeY, spec.holeRx, spec.holeRy, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.ellipse(x, spec.holeY - spec.holeRy * 0.55, spec.holeRx * 1.3, spec.holeRy * 0.9, 0, 0, Math.PI * 2);
    ctx.ellipse(x, spec.holeY + spec.holeRy * 0.25, spec.holeRx * 1.1, spec.holeRy * 0.9, 0, 0, Math.PI * 2, true);
    ctx.fillStyle = dark ? "rgba(0,0,0,0.75)" : "rgba(58,44,32,0.55)";
    ctx.fill("evenodd");
    ctx.restore();
  }
  ctx.restore();
}

function binderSpec(length: number, unit: number) {
  const count = length > 900 * unit ? 4 : length > 520 * unit ? 3 : 2;
  const inset = length * (count === 2 ? 0.28 : 0.16);
  const span = length - inset * 2;
  return {
    xs: Array.from({ length: count }, (_, index) => inset + (span * index) / Math.max(1, count - 1)),
    holeY: 18 * unit,
    radius: 6.7 * unit,
  };
}

function drawBinderHoles(ctx: CanvasRenderingContext2D, length: number, unit: number, dark: boolean) {
  const spec = binderSpec(length, unit);
  ctx.save();
  for (const x of spec.xs) {
    ctx.globalCompositeOperation = "source-over";
    ctx.beginPath();
    ctx.arc(x, spec.holeY + 0.8 * unit, spec.radius + 1.6 * unit, 0, Math.PI * 2);
    ctx.fillStyle = dark ? "rgba(0,0,0,0.45)" : "rgba(80,60,40,0.2)";
    ctx.fill();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, spec.holeY, spec.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, spec.holeY, spec.radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(x, spec.holeY, spec.radius + 3 * unit, 0, Math.PI * 2);
    ctx.arc(x, spec.holeY + 2.4 * unit, spec.radius, 0, Math.PI * 2, true);
    ctx.fillStyle = dark ? "rgba(0,0,0,0.75)" : "rgba(58,44,32,0.5)";
    ctx.fill("evenodd");
    ctx.restore();
  }
  ctx.restore();
}

/** Punch the sheet (in page pixels) for bindings that go through the paper. */
function punch(ctx: CanvasRenderingContext2D, kind: NotebookKind, width: number, height: number, unit: number, dark: boolean) {
  if (kind === "coil-top" || kind === "coil-left") {
    alongEdge(ctx, kind, 0, 0, width, height, (length) => drawHoles(ctx, length, unit, dark));
  } else if (kind === "binder") {
    alongEdge(ctx, kind, 0, 0, width, height, (length) => drawBinderHoles(ctx, length, unit, dark));
  }
}

/** A satin-metal loop, shared between the wire and loose-leaf bindings. */
function metalLoop(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, u: number, brass: boolean) {
  const top = (brass ? -12 : -23) * u;
  const gauge = (brass ? 2.9 : 5.2) * u;
  const gradient = ctx.createLinearGradient(0, top, 0, y);
  const tones = brass
    ? ["#a48a5c", "#f5e2b8", "#ab8a57", "#ead2a3", "#917040"]
    : ["#79818b", "#f3f5f8", "#7d858f", "#e8ecf0", "#68707a"];
  tones.forEach((c, i) => gradient.addColorStop(i / 4, c));
  ctx.save();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x + radius, 0);
  ctx.bezierCurveTo(x + radius, top * 1.43, x - radius * .35, top * 1.35, x, y);
  ctx.lineWidth = gauge + .9 * u;
  ctx.shadowBlur = 2 * u;
  ctx.shadowOffsetX = 1.35 * u;
  ctx.shadowOffsetY = 1.8 * u;
  ctx.shadowColor = "rgba(44,34,18,.24)";
  ctx.strokeStyle = brass ? "#88714c" : "#69717b";
  ctx.stroke();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = gauge;
  ctx.strokeStyle = gradient;
  ctx.stroke();
  ctx.restore();
}

function drawRings(ctx: CanvasRenderingContext2D, length: number, unit: number) {
  const spec = binderSpec(length, unit);
  for (const x of spec.xs) metalLoop(ctx, x, spec.holeY, 18 * unit, unit, false);
}

function drawPadStrip(ctx: CanvasRenderingContext2D, length: number, unit: number) {
  ctx.save();
  const tape = ctx.createLinearGradient(0, -6 * unit, 0, 12 * unit);
  tape.addColorStop(0, "#9ba89d");
  tape.addColorStop(.24, "#798e84");
  tape.addColorStop(1, "#526c63");
  ctx.fillStyle = tape;
  ctx.fillRect(0, -6 * unit, length, 18 * unit);
  ctx.fillStyle = "rgba(255,255,255,.10)";
  for (let x = 0; x < length; x += Math.max(1, 2.2 * unit)) ctx.fillRect(x, -6 * unit, .55 * unit, 18 * unit);
  ctx.fillStyle = "rgba(44,54,48,.12)";
  ctx.fillRect(0, 12 * unit, length, 1.2 * unit);
  ctx.restore();
}

/** Draw the binding over a sheet placed at (left, top) on `ctx`. */
export function drawBinding(
  ctx: CanvasRenderingContext2D,
  kind: NotebookKind,
  left: number,
  top: number,
  width: number,
  height: number,
  unit: number,
) {
  if (kind === "coil-top" || kind === "coil-left") {
    alongEdge(ctx, kind, left, top, width, height, (length) => drawCoil(ctx, 0, 0, length, unit));
  } else if (kind === "binder") {
    alongEdge(ctx, kind, left, top, width, height, (length) => drawRings(ctx, length, unit));
  } else if (kind === "pad") {
    alongEdge(ctx, kind, left, top, width, height, (length) => drawPadStrip(ctx, length, unit));
  } else {
    // the gutter of a bound book
    ctx.save();
    const gutter = ctx.createLinearGradient(left, 0, left + width * 0.09, 0);
    gutter.addColorStop(0, "rgba(40,28,18,0.28)");
    gutter.addColorStop(0.35, "rgba(40,28,18,0.08)");
    gutter.addColorStop(1, "rgba(40,28,18,0)");
    ctx.fillStyle = gutter;
    ctx.fillRect(left, top, width * 0.09, height);
    ctx.restore();
  }
}

/**
 * Wire loops: each comes up out of its hole, curls over the top edge of the
 * sheet and disappears behind it. `top` is the sheet's top edge in px.
 */
export function drawCoil(ctx: CanvasRenderingContext2D, left: number, top: number, width: number, unit: number) {
  const spec = coilSpec(width, unit);
  for (const x of spec.xs) metalLoop(ctx, left + x, top + spec.holeY, 11 * unit, unit, true);
}

/** Centered imprint for the inside cover and the heading of the long PNG. */
function imprint(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size, size);
  ctx.fillStyle = "#b29862";
  for (const side of [-1, 1]) ctx.fillRect(side * 1.7 - 1.02, -.019, 2.04, .038);
  ctx.beginPath();
  ctx.moveTo(0,-.46);
  ctx.quadraticCurveTo(.06,-.06,.37,0);
  ctx.quadraticCurveTo(.06,.06,0,.46);
  ctx.quadraticCurveTo(-.06,.06,-.37,0);
  ctx.quadraticCurveTo(-.06,-.06,0,-.46);
  ctx.fill();
  ctx.restore();
}

function frontispiece(ctx: CanvasRenderingContext2D, title: string, count: number, width: number, height: number, dark: boolean) {
  const size = Math.min(width, height);
  const chars = Array.from(title);
  if (chars.length > 52) chars.splice(51, chars.length, "…");
  const perLine = Math.max(10, Math.ceil(width / (size * .1)));
  const lines = [];
  for (let i = 0; i < chars.length; i += perLine) lines.push(chars.slice(i, i + perLine).join(""));
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = dark ? "#e6e1d5" : "#3d4262";
  ctx.font = '500 ' + size * .078 + 'px "Songti SC", "Noto Serif CJK SC", serif';
  const middle = (lines.length - 1) / 2;
  lines.forEach((line, i) => ctx.fillText(line, 0, size * ((i - middle) * .117 - .065), width * .8));
  imprint(ctx, 0, size * (.024 + middle * .117), size * .035);
  ctx.fillStyle = dark ? "#b7b3b2" : "#827d72";
  ctx.font = size * .029 + 'px "PingFang SC", system-ui';
  ctx.fillText("纸间  ·  共 " + count + " 页", 0, size * (.091 + middle * .117));
  ctx.restore();
}

async function prepare(engine: SketchEngine) {
  await loadSceneFonts(engine.elements, [{ font: "kuaile", text: `${engine.sketchName}纸未命名草稿` }]);
  if (typeof document !== "undefined" && document.fonts) await document.fonts.ready;
  await primeImages(engine.elements);
}

/** Paint one page on the shared sheet, punched, at `unit` px per world unit. */
function paintPage(engine: SketchEngine, book: Notebook, page: NotePage, unit: number, kind: NotebookKind) {
  const width = Math.max(1, Math.round(book.width * unit));
  const height = Math.max(1, Math.round(book.height * unit));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const cx = page.box.x + page.box.width / 2;
  const cy = page.box.y + page.box.height / 2;
  const box = { x: cx - book.width / 2, y: cy - book.height / 2, width: book.width, height: book.height };
  renderScene({
    canvas,
    dpr: 1,
    width,
    height,
    elements: page.elements,
    preview: null,
    view: { zoom: unit, x: -box.x * unit, y: -box.y * unit },
    paper: engine.paper,
    sheet: engine.sheet,
    frame: engine.frame,
    sheets: [{ id: "page", label: "", box, active: false }],
    orphans: false,
    selection: new Set(),
    marquee: null,
    hideId: null,
    hoverId: null,
    pointer: null,
    tool: "select",
    style: engine.style,
    showUi: false,
    bare: true,
  });
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    punch(ctx, kind, width, height, unit, isDarkSheet(engine.sheet));
  }
  return canvas;
}

/** Prepare once per preview. The reader only renders the sheet(s) currently visible. */
export async function prepareNotebookPreview(engine: SketchEngine) {
  const book = collectNotebook(engine);
  if (book) await prepare(engine);
  return book;
}

export function paintNotebookPreview(
  canvas: HTMLCanvasElement, engine: SketchEngine, book: Notebook, kind: NotebookKind, turn: number,
  target = kind === "book" ? 1350 : 1850,
) {
  const bound = kind === "book";
  const edge = edgeOf(kind);
  const unit = scaleFor(book, target);
  const w = Math.max(1, Math.round(book.width * unit));
  const h = Math.max(1, Math.round(book.height * unit));
  const rim = Math.max(2, Math.round(Math.min(w,h) * (bound ? .019 : .008)));
  const reach = Math.ceil(reachOf(kind) * unit);
  const x = rim + (edge === "left" ? reach : 0);
  const y = rim + (edge === "top" ? reach : 0);
  canvas.width = x + (bound ? w * 2 : w) + rim;
  canvas.height = y + h + rim;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("无法打开预览画布");
  if (!bound) {
    ctx.fillStyle = isDarkSheet(engine.sheet) ? "#373844" : "#b1b5c5";
    ctx.beginPath();
    ctx.roundRect(x - rim, y, w + 2 * rim, h + rim, rim * .8);
    ctx.fill();
    ctx.fillStyle = isDarkSheet(engine.sheet) ? "#686871" : "#edeae2";
    ctx.fillRect(x, y, w, h + rim * .65);
    ctx.drawImage(paintPage(engine, book, book.pages[turn], unit, kind), x, y);
    drawBinding(ctx, kind, x, y, w, h, unit);
    return;
  }

  // Match the exported HTML: page 1 on the right, then 2–3, 4–5, etc.
  const night = isDarkSheet(engine.sheet);
  ctx.fillStyle = night ? "#32374f" : "#505878";
  ctx.beginPath();
  ctx.roundRect(0, 0, canvas.width, canvas.height, rim * 0.75);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "rgba(255,255,255,.08)";
  for (let i=0; i<canvas.width; i+=3) ctx.fillRect(i,0,1,canvas.height);
  for (let i=0; i<canvas.height; i+=3) ctx.fillRect(0,i,canvas.width,1);
  ctx.fillStyle = night ? "#62616b" : "#d8d4c7";
  ctx.fillRect(x-rim*.35,y+rim*.35,2*w+rim*.7,h);
  ctx.restore();
  for (const side of [0, 1]) {
    const page = book.pages[turn * 2 - 1 + side];
    const left = x + side * w;
    if (page) ctx.drawImage(paintPage(engine, book, page, unit, kind), left, y);
    else {
      ctx.fillStyle = night ? "#302f39" : "#f7f4eb";
      ctx.fillRect(left, y, w, h);
      if (side === 0 && turn === 0) {
        ctx.save();
        ctx.translate(left, y);
        frontispiece(ctx, notebookTitle(engine), book.pages.length, w, h, night);
        ctx.restore();
      }
    }
    ctx.save();
    if (side === 0) {
      ctx.translate(x + w, 0);
      ctx.scale(-1, 1);
    }
    drawBinding(ctx, kind, side === 0 ? 0 : left, y, w, h, unit);
    ctx.restore();
  }
}

export function notebookTitle(engine: SketchEngine) {
  const name = engine.sketchName.trim();
  return name && name !== "未命名草稿" ? name : "纸间笔记";
}

function safeName(name: string) {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, "").trim();
  return (cleaned || "纸间草稿").slice(0, 40);
}

function deskColor(sheet: string) {
  return isDarkSheet(sheet) ? "#222329" : "#efeee9";
}

/** All pages stacked into one tall image, with the draft tucked inside. */
export async function exportNotebookPng(engine: SketchEngine, kind: NotebookKind = "coil-top") {
  const book = collectNotebook(engine);
  if (!book) {
    engine.showToast("纸上还是空的");
    return;
  }
  engine.showToast(`正在装订${kindLabel(kind)}长图`);
  await prepare(engine);
  const bound = kind === "book";
  const turns = bound ? Math.floor(book.pages.length / 2) + 1 : book.pages.length;
  const pad = 56, gap = 72, head = 156;
  const sheet = document.createElement("canvas");
  let target = Math.min(2000, (bound ? 1300 : 1560) * Math.max(book.width, book.height) / book.width);
  paintNotebookPreview(sheet, engine, book, kind, 0, target);
  const available = Math.floor((30000 - head - pad - (turns - 1) * gap) / turns);
  if (available < 64) {
    engine.showToast("页数过多，请用网页格式导出");
    return;
  }
  if (sheet.height > available) {
    target = scaleFor(book, target) * Math.max(book.width, book.height) * (available - 6) / sheet.height;
    paintNotebookPreview(sheet, engine, book, kind, 0, target);
  }
  // Keep enough detail for a facing page, without allocating an oversized bitmap on long albums.
  const area = (sheet.width + pad * 2) * (head + pad + turns * (sheet.height + gap));
  if (area > 34_000_000) {
    target = scaleFor(book, target) * Math.max(book.width, book.height) * Math.sqrt(34_000_000 / area) * .96;
    paintNotebookPreview(sheet, engine, book, kind, 0, target);
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(480, sheet.width + pad * 2);
  canvas.height = head + pad + turns * sheet.height + (turns - 1) * gap;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dark = isDarkSheet(engine.sheet);
  ctx.fillStyle = deskColor(engine.sheet);
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const title = notebookTitle(engine);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = dark ? "#f1ede4" : "#3d4262";
  ctx.font = '500 41px "Songti SC", serif';
  ctx.fillText(title, canvas.width / 2, 64, canvas.width - pad * 2);
  imprint(ctx, canvas.width / 2, 116, 25);

  for (let turn = 0; turn < turns; turn++) {
    if (turn) paintNotebookPreview(sheet, engine, book, kind, turn, target);
    const top = head + turn * (sheet.height + gap);
    ctx.save();
    ctx.shadowColor = dark ? "rgba(0,0,0,.31)" : "rgba(48,41,35,.16)";
    ctx.shadowBlur = 20;
    ctx.shadowOffsetY = 7;
    ctx.drawImage(sheet, (canvas.width - sheet.width) / 2, top);
    ctx.restore();
    ctx.fillStyle = dark ? "#babac2" : "#736f67";
    ctx.font = '16px "SF Mono", monospace';
    const start = bound ? Math.max(turn * 2, 1) : turn + 1;
    const end = bound ? Math.min(turn * 2 + 1, book.pages.length) : start;
    ctx.fillText((end > start ? start + "–" + end : start) + " / " + book.pages.length,
      canvas.width / 2, top + sheet.height + 31);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    engine.showToast("长图太大了，没能画出来");
    return;
  }
  const packed = await embedInPng(blob, JSON.stringify(engine.toDocument()));
  download(packed, `${safeName(engine.sketchName)}·${kindLabel(kind)}.png`);
  engine.showToast("长图好了，拖回纸间还能接着改");
}

function imageUrl(canvas: HTMLCanvasElement) {
  const webp = canvas.toDataURL("image/webp", 0.94);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

/** One HTML file that opens as a notebook you can page through. */
export async function exportNotebookHtml(engine: SketchEngine, kind: NotebookKind = "coil-top") {
  const book = collectNotebook(engine);
  if (!book) {
    engine.showToast("纸上还是空的");
    return;
  }
  engine.showToast(`正在装订${kindLabel(kind)}`);
  await prepare(engine);
  const unit = scaleFor(book, 2000);
  const width = Math.max(1, Math.round(book.width * unit));
  const height = Math.max(1, Math.round(book.height * unit));
  const pages = book.pages.map((page) => imageUrl(paintPage(engine, book, page, unit, kind)));
  const edge = edgeOf(kind);
  const reach = Math.round(reachOf(kind) * unit);
  const marginTop = edge === "top" ? reach : 0;
  const marginLeft = edge === "left" ? reach : 0;

  let overlay = "";
  if (edge !== "none") {
    const binding = document.createElement("canvas");
    binding.width = width + marginLeft;
    binding.height = height + marginTop;
    const bindingCtx = binding.getContext("2d");
    if (bindingCtx) drawBinding(bindingCtx, kind, marginLeft, marginTop, width, height, unit);
    overlay = binding.toDataURL("image/png");
  }

  const title = notebookTitle(engine);
  const html = notebookViewerHtml({
    title,
    kind,
    kindLabel: kindLabel(kind),
    mode: edge === "none" ? "book" : edge,
    width,
    height,
    pages,
    overlay,
    marginTop,
    marginLeft,
    sheet: engine.sheet,
    desk: deskColor(engine.sheet),
    dark: isDarkSheet(engine.sheet),
    docScript: htmlDocScript(JSON.stringify(engine.toDocument())),
  });
  download(
    new Blob([html], { type: "text/html;charset=utf-8" }),
    `${safeName(engine.sketchName)}·${kindLabel(kind)}.html`,
  );
  engine.showToast(`${kindLabel(kind)}好了，双击就能翻；拖回纸间还能接着改`);
}

export async function exportNotebook(engine: SketchEngine, kind: NotebookKind, format: NotebookFormat) {
  if (format !== "png") await exportNotebookHtml(engine, kind);
  if (format !== "html") await exportNotebookPng(engine, kind);
}
