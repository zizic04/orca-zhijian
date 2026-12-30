import { cachedIds, packInfo, readPack, savePack, unpackFont } from "./font-cache";

const slices = new Map<string, { file: string; family: string; unicodeRange: string }[]>();
const installed = new Set<string>();
const loaded = new Set<string>();
const pending = new Map<string, Promise<boolean>>();
const notify = () => window.dispatchEvent(new Event("zj-fonts-changed"));
export const needsPack = (id: string) => !!packInfo(id) && !installed.has(id);
export const fontReady = (id: string) => !packInfo(id) || loaded.has(id);

export async function scanFonts() {
  try {
    const ids = await cachedIds();
    for (const id of ids) if (typeof id === "string" && packInfo(id)) installed.add(id);
  } catch { /* User can still draw with bundled fonts when storage is blocked. */ }
}

type Manifest = {
  rankSpans: [number, number][];
  fonts: Record<string, { family: string; basic: string; ranked: boolean[]; tail: string[] }>;
};

let started: Promise<void> | null = null;

function ranges(codes: number[]) {
  const sorted = [...new Set(codes)].sort((a, b) => a - b);
  const out: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  const push = () => out.push(start === prev ? `U+${start.toString(16)}` : `U+${start.toString(16)}-${prev.toString(16)}`);
  for (const code of sorted.slice(1)) {
    if (code === prev + 1) {
      prev = code;
      continue;
    }
    push();
    start = prev = code;
  }
  push();
  return out.join(",");
}

export function registerFonts() {
  if (started || typeof document === "undefined" || typeof FontFace === "undefined") return started;
  started = (async () => {
    const [manifest, rankText] = await Promise.all([
      fetch("/fonts/manifest.json").then((response) => response.json() as Promise<Manifest>),
      fetch("/fonts/rank.txt").then((response) => response.text()),
    ]);
    const rank = Array.from(rankText, (ch) => ch.codePointAt(0) ?? 0);
    const spanRanges = manifest.rankSpans.map(([start, end]) => ranges(rank.slice(start, end)));
    const descriptors = { weight: "400", style: "normal", display: "swap" } as const;
    for (const [id, font] of Object.entries(manifest.fonts)) {
      const add = (file: string, unicodeRange: string) => {
        if (!unicodeRange) return;
        if (packInfo(id)) {
          if (!slices.has(id)) slices.set(id, []);
          slices.get(id)!.push({file, family: font.family, unicodeRange});
          return;
        }
        const face = new FontFace(font.family, `url(/fonts/${id}/${file}.woff2) format("woff2")`, {
          ...descriptors,
          unicodeRange,
        });
        document.fonts.add(face);
      };
      // later faces win where ranges overlap: rare spans go in first
      font.tail.forEach((range, index) => add(`t${index}`, range));
      add("b", font.basic);
      font.ranked.forEach((present, index) => {
        if (present) add(`r${index}`, spanRanges[index]);
      });
    }
    await scanFonts();
  })().catch(() => undefined);
  return started;
}

export function fontsRegistered() {
  return registerFonts() ?? Promise.resolve();
}

async function prepare(id: string, bytes: ArrayBuffer) {
  const pieces = await unpackFont(id, bytes);
  const entries = slices.get(id);
  if (!entries || entries.length !== pieces.size) throw Error("字形索引不匹配");
  const faces = entries.map(({file, family, unicodeRange}) => {
    const chunk = pieces.get(file);
    if (!chunk) throw Error("字体包不完整");
    return new FontFace(family, chunk, {unicodeRange, weight: "400", style: "normal", display: "swap"});
  });
  await Promise.all(faces.map(face => face.load()));
  return faces;
}

function activate(id: string, faces: FontFace[]) {
  if (loaded.has(id)) return;
  faces.forEach(face => document.fonts.add(face));
  installed.add(id);
  loaded.add(id);
  notify();
}

// Read a previously imported package only when an open drawing needs it.
export async function restoreFont(id: string) {
  if (fontReady(id)) return true;
  await fontsRegistered();
  if (needsPack(id)) return false;
  if (!pending.has(id)) {
    const job = readPack(id)
      .then(data => prepare(id, data))
      .then(faces => { activate(id, faces); return true; })
      .catch(() => {
        if (!loaded.has(id)) installed.delete(id);
        notify();
        return loaded.has(id);
      })
      .finally(() => pending.delete(id));
    pending.set(id, job);
  }
  return pending.get(id)!;
}

export async function installFont(id: string, file: File) {
  if (file.size !== packInfo(id)?.size) throw Error("字体包大小不匹配，请选择 " + id + ".zjfont");
  await fontsRegistered();
  const data = await file.arrayBuffer();
  const faces = await prepare(id, data);
  try {
    await savePack(id, data);
  } catch {
    throw Error("无法保存字体，请检查本机剩余空间和插件存储设置。");
  }
  activate(id, faces);
}
