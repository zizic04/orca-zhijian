import type { Box, DrawStyle, FillStyle, FrameId, Instrument, Paper, TextFont, Tool } from "./types";

export const INSTRUMENTS: Record<
  Instrument,
  { label: string; strokeWidth: number; roughness: number; bowing: number }
> = {
  pencil: { label: "铅笔", strokeWidth: 1.6, roughness: 1.85, bowing: 1.6 },
  pen: { label: "钢笔", strokeWidth: 2.15, roughness: 0.35, bowing: 0.25 },
  brush: { label: "毛笔", strokeWidth: 4.4, roughness: 2.55, bowing: 2.3 },
  crayon: { label: "蜡笔", strokeWidth: 3.2, roughness: 2.2, bowing: 1.9 },
  charcoal: { label: "炭笔", strokeWidth: 2.6, roughness: 3.2, bowing: 2.8 },
  marker: { label: "马克笔", strokeWidth: 5.4, roughness: 0.45, bowing: 0.35 },
};

export const INKS = [
  { name: "浓墨", value: "#1e1b18" },
  { name: "长春花", value: "#6667ab" },
  { name: "绛朱", value: "#9a4038" },
  { name: "黛蓝", value: "#31465c" },
  { name: "苍苔", value: "#3f5c4c" },
  { name: "泥金", value: "#9a7340" },
  { name: "酒红", value: "#7d3e4a" },
  { name: "石青", value: "#3a5568" },
  { name: "赭石", value: "#8d5340" },
  { name: "牙白", value: "#f4efe6" },
] as const;

export const FILLS: { id: FillStyle; label: string }[] = [
  { id: "none", label: "不填" },
  { id: "hachure", label: "排线" },
  { id: "solid", label: "平涂" },
  { id: "cross-hatch", label: "交叉" },
  { id: "dots", label: "点彩" },
];

export const PAPERS: { id: Paper; label: string }[] = [
  { id: "plain", label: "素纸" },
  { id: "dots", label: "点阵" },
  { id: "grid", label: "方格" },
  { id: "manuscript", label: "稿纸" },
  { id: "night", label: "夜墨" },
];

export const FRAMES: {
  id: FrameId;
  label: string;
  width: number;
  height: number;
  exportWidth: number;
  exportHeight: number;
}[] = [
  { id: "free", label: "自由", width: 0, height: 0, exportWidth: 0, exportHeight: 0 },
  { id: "cinema", label: "21:9", width: 1008, height: 432, exportWidth: 2520, exportHeight: 1080 },
  { id: "wide", label: "16:9", width: 960, height: 540, exportWidth: 1920, exportHeight: 1080 },
  { id: "laptop", label: "16:10", width: 960, height: 600, exportWidth: 1920, exportHeight: 1200 },
  { id: "photo", label: "3:2", width: 960, height: 640, exportWidth: 1920, exportHeight: 1280 },
  { id: "standard", label: "4:3", width: 960, height: 720, exportWidth: 1600, exportHeight: 1200 },
  { id: "square", label: "1:1", width: 800, height: 800, exportWidth: 1080, exportHeight: 1080 },
  { id: "feed", label: "4:5", width: 768, height: 960, exportWidth: 1080, exportHeight: 1350 },
  { id: "poster", label: "3:4", width: 720, height: 960, exportWidth: 1080, exportHeight: 1440 },
  { id: "sheet", label: "A4", width: 700, height: 990, exportWidth: 1400, exportHeight: 1980 },
  { id: "story", label: "9:16", width: 540, height: 960, exportWidth: 1080, exportHeight: 1920 },
];

export function isFrame(value: unknown): value is FrameId {
  return FRAMES.some((frame) => frame.id === value);
}

export function frameById(id: FrameId) {
  return FRAMES.find((frame) => frame.id === id) ?? FRAMES[0];
}

export function framePage(id: FrameId): Box | null {
  const frame = frameById(id);
  if (frame.width <= 0 || frame.height <= 0) return null;
  return { x: -frame.width / 2, y: -frame.height / 2, width: frame.width, height: frame.height };
}

export function isPageFrame(value: unknown): value is Exclude<FrameId, "free"> {
  return typeof value === "string" && value !== "free" && FRAMES.some((frame) => frame.id === value);
}

const PAGE_GAP = 88;
export const MAX_PAGES = 24;

export type PlacedPage = {
  id: string;
  frame: Exclude<FrameId, "free">;
  box: Box;
};

export function layoutPages(
  pages: { id: string; frame: Exclude<FrameId, "free"> }[],
  columns: number,
): PlacedPage[] {
  const count = Math.max(1, Math.min(6, Math.round(columns) || 3));
  const rows: { id: string; frame: Exclude<FrameId, "free"> }[][] = [];
  for (let index = 0; index < pages.length; index += count) rows.push(pages.slice(index, index + count));
  const rowSizes = rows.map((row) =>
    row.map((page) => {
      const spec = frameById(page.frame);
      return { width: spec.width, height: spec.height };
    }),
  );
  const rowWidths = rowSizes.map(
    (sizes) => sizes.reduce((sum, size) => sum + size.width, 0) + PAGE_GAP * Math.max(0, sizes.length - 1),
  );
  const rowHeights = rowSizes.map((sizes) => Math.max(0, ...sizes.map((size) => size.height)));
  const boardWidth = Math.max(0, ...rowWidths);
  const boardHeight =
    rowHeights.reduce((sum, height) => sum + height, 0) + PAGE_GAP * Math.max(0, rows.length - 1);
  let y = -boardHeight / 2;
  const placed: PlacedPage[] = [];
  rows.forEach((row, rowIndex) => {
    let x = -boardWidth / 2;
    row.forEach((page, columnIndex) => {
      const size = rowSizes[rowIndex][columnIndex];
      placed.push({
        id: page.id,
        frame: page.frame,
        box: { x, y, width: size.width, height: size.height },
      });
      x += size.width + PAGE_GAP;
    });
    y += rowHeights[rowIndex] + PAGE_GAP;
  });
  return placed;
}

export function pagesBounds(pages: PlacedPage[]): Box | null {
  if (!pages.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const page of pages) {
    minX = Math.min(minX, page.box.x);
    minY = Math.min(minY, page.box.y);
    maxX = Math.max(maxX, page.box.x + page.box.width);
    maxY = Math.max(maxY, page.box.y + page.box.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function normalizeColumns(value: unknown) {
  const count = typeof value === "number" ? Math.round(value) : 3;
  if (!Number.isFinite(count)) return 3;
  return Math.max(1, Math.min(6, count));
}

export function cleanNote(value: unknown) {
  return typeof value === "string" ? value.slice(0, 4000) : "";
}

export function cleanEffect(value: unknown): "glide" | "fade" | "morph" {
  return value === "fade" || value === "morph" || value === "glide" ? value : "glide";
}

export function normalizePages(
  value: unknown,
  frame: FrameId,
): { id: string; frame: Exclude<FrameId, "free">; note: string; effect: "glide" | "fade" | "morph" }[] {
  const pages: { id: string; frame: Exclude<FrameId, "free">; note: string; effect: "glide" | "fade" | "morph" }[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      if (!item || typeof item !== "object") continue;
      const raw = item as Record<string, unknown>;
      if (!isPageFrame(raw.frame)) continue;
      pages.push({
        id: typeof raw.id === "string" && raw.id ? raw.id : crypto.randomUUID(),
        frame: raw.frame,
        note: cleanNote(raw.note),
        effect: cleanEffect(raw.effect),
      });
      if (pages.length >= MAX_PAGES) break;
    }
  }
  if (!pages.length && isPageFrame(frame)) pages.push({ id: crypto.randomUUID(), frame, note: "", effect: "glide" });
  return pages;
}

export function normalizeActivePage(id: unknown, pages: { id: string }[]) {
  if (typeof id === "string" && pages.some((page) => page.id === id)) return id;
  return pages[0]?.id ?? null;
}

export const PALETTES: {
  id: string;
  name: string;
  note: string;
  recommended: boolean;
  sheet: string;
  paper: Paper;
  stroke: string;
  inks: { name: string; value: string }[];
}[] = [
  {
    id: "peri",
    name: "长春花",
    note: "主色长春花紫，藤紫、墨紫、丁香、暖杏是一套",
    recommended: true,
    sheet: "#f4f2f7",
    paper: "plain",
    stroke: "#6667ab",
    inks: [
      { name: "长春花", value: "#6667ab" },
      { name: "藤紫", value: "#3f4184" },
      { name: "墨紫", value: "#26243a" },
      { name: "丁香", value: "#7d6eaa" },
      { name: "暖杏", value: "#8d6848" },
    ],
  },
  {
    id: "xuan",
    name: "素宣",
    note: "少色，宣纸上只留浓淡两种墨",
    recommended: true,
    sheet: "#f6f3ec",
    paper: "plain",
    stroke: "#1e1b18",
    inks: [
      { name: "浓墨", value: "#1e1b18" },
      { name: "淡墨", value: "#6a645c" },
      { name: "茶", value: "#6d5346" },
      { name: "远山", value: "#4a5960" },
      { name: "朱印", value: "#8e463c" },
    ],
  },
  {
    id: "lecture",
    name: "讲堂",
    note: "暖纸，矿物色压得很低",
    recommended: true,
    sheet: "#f4efe6",
    paper: "plain",
    stroke: "#241f1c",
    inks: [
      { name: "松烟", value: "#241f1c" },
      { name: "绛朱", value: "#9a4038" },
      { name: "黛蓝", value: "#31465c" },
      { name: "苍苔", value: "#3f5c4c" },
      { name: "泥金", value: "#9a7340" },
    ],
  },
  {
    id: "mineral",
    name: "石青",
    note: "灰纸上的矿物色，适合图解",
    recommended: false,
    sheet: "#e8e4dc",
    paper: "plain",
    stroke: "#1c1a17",
    inks: [
      { name: "墨", value: "#1c1a17" },
      { name: "石青", value: "#3a5568" },
      { name: "珊瑚", value: "#9a534c" },
      { name: "青绿", value: "#466058" },
      { name: "赤金", value: "#8f7044" },
    ],
  },
  {
    id: "slide",
    name: "幻灯",
    note: "投影仍清楚，颜色不再发飘",
    recommended: true,
    sheet: "#f7f4ee",
    paper: "plain",
    stroke: "#1a1816",
    inks: [
      { name: "墨", value: "#1a1816" },
      { name: "藏青", value: "#243e5c" },
      { name: "赤", value: "#a34738" },
      { name: "松绿", value: "#3c5e4a" },
      { name: "铜", value: "#8d6b3a" },
    ],
  },
  {
    id: "chalk",
    name: "黑板",
    note: "夜色口播，粉笔换成牙白和泥金",
    recommended: false,
    sheet: "#1a2220",
    paper: "plain",
    stroke: "#efe8d8",
    inks: [
      { name: "牙白", value: "#efe8d8" },
      { name: "泥金", value: "#d4b483" },
      { name: "石绿", value: "#7ea394" },
      { name: "胭脂", value: "#d4a097" },
      { name: "月白", value: "#b7c4c8" },
    ],
  },
  {
    id: "moss",
    name: "青简",
    note: "像一块旧青瓷",
    recommended: false,
    sheet: "#e4ebe4",
    paper: "plain",
    stroke: "#1c2c2a",
    inks: [
      { name: "青墨", value: "#1c2c2a" },
      { name: "赭", value: "#8d5340" },
      { name: "石青", value: "#3d5c62" },
      { name: "茶", value: "#6b5344" },
      { name: "松烟", value: "#2a2622" },
    ],
  },
  {
    id: "folio",
    name: "册页",
    note: "稿纸，酒红和花青都很收敛",
    recommended: false,
    sheet: "#f1ebe1",
    paper: "manuscript",
    stroke: "#2a2420",
    inks: [
      { name: "松烟", value: "#2a2420" },
      { name: "酒红", value: "#7d3e4a" },
      { name: "花青", value: "#3a5168" },
      { name: "苔", value: "#4a6352" },
      { name: "琥珀", value: "#8f6a38" },
    ],
  },
];

export function paletteById(id: string | null) {
  if (!id) return null;
  return PALETTES.find((palette) => palette.id === id) ?? null;
}

export const SHEETS = [
  { name: "白色", value: "#ffffff" },
  { name: "素纸", value: "#f3efe6" },
  { name: "米黄", value: "#f3e6c8" },
  { name: "豆青", value: "#d5e0d6" },
  { name: "月白", value: "#e3e8ea" },
  { name: "长春", value: "#e4e1ef" },
  { name: "胭脂", value: "#ead4cf" },
  { name: "藤黄", value: "#ead9b8" },
  { name: "夜墨", value: "#161513" },
] as const;

export const TOOLS: { id: Tool; label: string; key: string; digit?: string }[] = [
  { id: "select", label: "选择", key: "V", digit: "1" },
  { id: "hand", label: "平移", key: "H" },
  { id: "rect", label: "矩形", key: "R", digit: "2" },
  { id: "ellipse", label: "椭圆", key: "O", digit: "4" },
  { id: "diamond", label: "菱形", key: "D", digit: "3" },
  { id: "arrow", label: "箭头", key: "A", digit: "5" },
  { id: "line", label: "直线", key: "L", digit: "6" },
  { id: "draw", label: "随手", key: "P", digit: "7" },
  { id: "text", label: "文字", key: "T", digit: "8" },
  { id: "eraser", label: "橡皮", key: "E", digit: "0" },
  { id: "frame", label: "画框", key: "F" },
  { id: "lasso", label: "套索", key: "G" },
  { id: "laser", label: "激光", key: "K" },
  { id: "bucket", label: "油漆", key: "B" },
];

export const TOOL_KEYS = new Map<string, Tool>([["x", "draw"]]);
for (const { id, key, digit } of TOOLS) {
  TOOL_KEYS.set(key.toLowerCase(), id);
  if (digit) TOOL_KEYS.set(digit, id);
}

export const TEXT_FONTS: { id: TextFont; label: string }[] = [
  { id: "hand", label: "秀气" },
  { id: "round", label: "圆润" },
  { id: "flow", label: "飘逸" },
  { id: "casual", label: "随性" },
  { id: "quiet", label: "文青" },
  { id: "marker", label: "小赖" },
  { id: "kuaile", label: "快乐" },
  { id: "longcang", label: "龙藏" },
  { id: "brush", label: "毛笔" },
  { id: "cursive", label: "行书" },
  { id: "xiaowei", label: "小薇" },
  { id: "huangyou", label: "黄油" },
  { id: "smiley", label: "得意黑" },
  { id: "manhei", label: "漫黑" },
  { id: "yozai", label: "悠哉" },
  { id: "yuan975", label: "975圆" },
  { id: "chillround", label: "寒蝉圆" },
  { id: "zhuokai", label: "拙楷" },
  { id: "maocao", label: "草书" },
  { id: "kai", label: "楷体" },
  { id: "song", label: "宋体" },
  { id: "hei", label: "黑体" },
];

export const defaultStyle: DrawStyle = {
  stroke: "#2a2622",
  fill: "transparent",
  fillStyle: "none",
  strokeWidth: INSTRUMENTS.pencil.strokeWidth,
  roughness: INSTRUMENTS.pencil.roughness,
  opacity: 1,
  instrument: "pencil",
  textFont: "hand",
  fillGap: 12,
};

export function paperColor(paper: Paper) {
  if (paper === "night") return "#1b1815";
  if (paper === "manuscript") return "#f7f1e3";
  return "#f3ecdf";
}

function channel(value: number) {
  const unit = value / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance(rgb: [number, number, number]) {
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function contrast(left: number, right: number) {
  const lighter = Math.max(left, right);
  const darker = Math.min(left, right);
  return (lighter + 0.05) / (darker + 0.05);
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const body =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((part) => part + part)
          .join("")
      : match[1];
  return [parseInt(body.slice(0, 2), 16), parseInt(body.slice(2, 4), 16), parseInt(body.slice(4, 6), 16)];
}

export function normalizeSheet(value: unknown, fallback = "#f3ecdf") {
  if (typeof value !== "string") return fallback;
  const match = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(value.trim());
  if (!match) return fallback;
  const body =
    match[1].length === 3
      ? match[1]
          .split("")
          .map((part) => part + part)
          .join("")
      : match[1];
  return `#${body.toLowerCase()}`;
}

export function sheetLuminance(color: string) {
  const rgb = parseHex(color);
  return rgb ? luminance(rgb) : 0.8;
}

export function isDarkSheet(color: string) {
  return sheetLuminance(color) < 0.35;
}

/** Keep the stored ink, but shift it on screen when it would disappear into the sheet. */
export function inkForPaper(color: string, ground: Paper | string) {
  if (color === "transparent") return color;
  const ink = parseHex(color);
  const groundHex = ground.startsWith("#") ? ground : paperColor(ground as Paper);
  const parsed = parseHex(groundHex);
  if (!ink || !parsed) return color;
  const groundLum = luminance(parsed);
  if (contrast(luminance(ink), groundLum) >= 2.4) return color;
  const toward: [number, number, number] = groundLum > 0.4 ? [42, 38, 34] : [244, 239, 228];
  let mix = 1;
  let best = toward;
  for (let step = 0; step < 7; step += 1) {
    const trial: [number, number, number] = [
      Math.round(ink[0] + (toward[0] - ink[0]) * mix),
      Math.round(ink[1] + (toward[1] - ink[1]) * mix),
      Math.round(ink[2] + (toward[2] - ink[2]) * mix),
    ];
    if (contrast(luminance(trial), groundLum) >= 2.4) best = trial;
    mix -= 0.12;
  }
  return `#${best.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

export function isPaper(value: unknown): value is Paper {
  return PAPERS.some((paper) => paper.id === value);
}

export function isFillStyle(value: unknown): value is FillStyle {
  return FILLS.some((fill) => fill.id === value);
}

export function isInstrument(value: unknown): value is Instrument {
  return (
    value === "pencil" ||
    value === "pen" ||
    value === "brush" ||
    value === "crayon" ||
    value === "charcoal" ||
    value === "marker"
  );
}

export function isTextFont(value: unknown): value is TextFont {
  return TEXT_FONTS.some((font) => font.id === value);
}
