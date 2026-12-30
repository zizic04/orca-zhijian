import { fontsRegistered, restoreFont, fontReady } from "./fontfaces";
import type { SceneElement, TextFont } from "./types";

export const LINE_HEIGHT = 1.35;

const HEI =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Noto Sans SC", "Microsoft YaHei", "WenQuanYi Micro Hei", sans-serif';

const HAND = '"KaiTi", "STKaiti", cursive';
const SONG = '"Songti SC", "STSong", "SimSun", serif';

// Each family is served from public/fonts as unicode-range slices (see
// tools/split-fonts.py), so only the characters on the page get downloaded.
const familyFor: Partial<Record<TextFont, string>> = {
  hand: "Zhijian Hand",
  round: "Zhijian Round",
  flow: "Zhijian Flow",
  casual: "Zhijian Casual",
  quiet: "Zhijian Quiet",
  marker: "Zhijian Marker",
  kai: "Zhijian Kai",
  song: "Zhijian Song",
  kuaile: "Zhijian Kuaile",
  xiaowei: "Zhijian Xiaowei",
  huangyou: "Zhijian Huangyou",
  brush: "Zhijian Brush",
  cursive: "Zhijian Cursive",
  longcang: "Zhijian Longcang",
  smiley: "Zhijian Smiley",
  manhei: "Zhijian Manhei",
  yozai: "Zhijian Yozai",
  yuan975: "Zhijian Yuan975",
  chillround: "Zhijian ChillRound",
  zhuokai: "Zhijian Zhuokai",
  maocao: "Zhijian Maocao",
};

const fallbackFor: Record<TextFont, string> = {
  hand: HAND,
  round: HAND,
  flow: HAND,
  casual: HAND,
  quiet: HAND,
  marker: HAND,
  kai: '"Kaiti SC", "KaiTi", "STKaiti", cursive',
  song: SONG,
  kuaile: HEI,
  xiaowei: SONG,
  huangyou: HEI,
  brush: HAND,
  cursive: HAND,
  longcang: HAND,
  smiley: HEI,
  manhei: HEI,
  yozai: HAND,
  yuan975: HEI,
  chillround: HEI,
  zhuokai: HAND,
  maocao: HAND,
  hei: HEI,
};

export function fontFamilyCss(font: TextFont) {
  const family = familyFor[font];
  return family ? `"${family}", ${fallbackFor[font]}` : HEI;
}

/** Kept for callers that reset after fonts arrive; families are static now. */
export function clearFontCache() {}

export function canvasFont(size: number, font: TextFont = "hand") {
  return `${size}px ${fontFamilyCss(font)}`;
}

const requested = new Set<string>();

/**
 * Canvas text does not always make the browser fetch a web font, so ask for
 * the slices the scene needs. Resolves once they are in (or failed).
 */
export async function loadSceneFonts(elements: SceneElement[], extra: { font: TextFont; text: string }[] = []) {
  if (typeof document === "undefined" || !document.fonts) return false;
  await fontsRegistered();
  const byFont = new Map<TextFont, Set<string>>();
  const take = (font: TextFont, text: string) => {
    if (!familyFor[font]) return;
    const set = byFont.get(font) ?? new Set<string>();
    for (const ch of text) set.add(ch);
    byFont.set(font, set);
  };
  for (const element of elements) if (element.type === "text") take(element.font, element.text);
  for (const item of extra) take(item.font, item.text);
  await Promise.all([...byFont.keys()].map(restoreFont));
  const jobs: Promise<unknown>[] = [];
  for (const [font, chars] of byFont) {
    if (!fontReady(font)) continue;
    const fresh = [...chars].filter((ch) => !requested.has(`${font}:${ch}`));
    if (!fresh.length) continue;
    for (const ch of fresh) requested.add(`${font}:${ch}`);
    jobs.push(document.fonts.load(`32px "${familyFor[font]}"`, fresh.join("")).catch(() => []));
  }
  if (!jobs.length) return false;
  await Promise.all(jobs);
  return true;
}

function context() {
  if (!measureContext) {
    const canvas = document.createElement("canvas");
    measureContext = canvas.getContext("2d");
  }
  if (!measureContext) throw new Error("无法量字");
  return measureContext;
}

let measureContext: CanvasRenderingContext2D | null = null;

export type TextSpacing = { letterSpacing?: number; lineHeight?: number };

export function lineHeightOf(spacing?: TextSpacing) {
  return spacing?.lineHeight ?? LINE_HEIGHT;
}

/** Width of one line with the extra letter spacing (canvas letterSpacing adds it after every glyph). */
export function lineWidth(ctx: CanvasRenderingContext2D, line: string, fontSize: number, letterSpacing = 0) {
  const base = ctx.measureText(line || " ").width;
  if (!letterSpacing) return base;
  return base + Array.from(line).length * letterSpacing * fontSize;
}

export function measureText(text: string, fontSize: number, font: TextFont = "hand", spacing?: TextSpacing) {
  const ctx = context();
  ctx.font = canvasFont(fontSize, font);
  const lines = (text.length ? text : " ").split("\n");
  const leading = lineHeightOf(spacing);
  let width = 8;
  for (const line of lines) {
    width = Math.max(width, lineWidth(ctx, line, fontSize, spacing?.letterSpacing ?? 0));
  }
  return {
    width: width + 4,
    height: Math.max(fontSize * leading, lines.length * fontSize * leading),
  };
}
