import { safeWebUrl } from "./web";
import { isImageSrc, isVideoSrc } from "./media";
import {
  isInstrument,
  isFillStyle,
  isFrame,
  isPaper,
  isTextFont,
  normalizeActivePage,
  normalizeColumns,
  cleanNote,
  normalizePages,
  normalizeSheet,
  paletteById,
  paperColor,
} from "./palette";
import type { VideoProvider } from "./types";
import type { AlbumFile, SceneElement, StoredSketch } from "./types";

export const ALBUM_KEY = "zhijian.album.v1";

function finite(value: unknown, fallback = 0) {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function sanitizeElement(value: unknown, project = false): SceneElement | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const type = raw.type;
  if (
    type !== "rect" &&
    type !== "ellipse" &&
    type !== "diamond" &&
    type !== "line" &&
    type !== "arrow" &&
    type !== "draw" &&
    type !== "text" &&
    type !== "image" &&
    type !== "web" &&
    type !== "video"
  ) {
    return null;
  }

  const link = safeWebUrl(raw.link);
  const common = {
    ...(link ? { link } : {}),
    ...(raw.strokeStyle === "dashed" || raw.strokeStyle === "dotted"
      ? { strokeStyle: raw.strokeStyle as "dashed" | "dotted" } : {}),
    ...(Number.isFinite(raw.cornerRadius) ? { cornerRadius: Math.max(0, Number(raw.cornerRadius)) } : {}),
    id: typeof raw.id === "string" && raw.id ? raw.id : crypto.randomUUID(),
    x: finite(raw.x),
    y: finite(raw.y),
    width: finite(raw.width),
    height: finite(raw.height),
    stroke: typeof raw.stroke === "string" ? raw.stroke : "#2a2622",
    fill: typeof raw.fill === "string" ? raw.fill : "transparent",
    fillStyle: isFillStyle(raw.fillStyle) ? raw.fillStyle : "none",
    strokeWidth: clampWidth(finite(raw.strokeWidth, 2)),
    roughness: Math.max(0, Math.min(6, finite(raw.roughness, 1))),
    opacity: Math.max(0, Math.min(1, finite(raw.opacity, 1))),
    seed: Math.floor(finite(raw.seed, 1)),
    instrument: isInstrument(raw.instrument) ? raw.instrument : "pencil",
    ...(Number.isFinite(raw.fillGap) ? { fillGap: Math.max(3, Math.min(48, Number(raw.fillGap))) } : {}),
  };

  if (type === "line" || type === "arrow" || type === "draw") {
    if (!Array.isArray(raw.points)) return null;
    const points = raw.points.flatMap((point) => {
      if (!point || typeof point !== "object") return [];
      const item = point as Record<string, unknown>;
      if (!Number.isFinite(item.x) || !Number.isFinite(item.y)) return [];
      const next = { x: Number(item.x), y: Number(item.y) };
      if (typeof item.pressure === "number" && Number.isFinite(item.pressure)) {
        return [{ ...next, pressure: item.pressure }];
      }
      return [next];
    });
    if (type !== "draw" && points.length < 2) return null;
    if (type === "draw" && points.length < 1) return null;
    if (type === "draw") {
      return { ...common, type, points, ...(raw.continuous === true ? { continuous: true as const } : {}) };
    }
    if (project) return { ...common, type, points };
    return { ...common, type, points: points.slice(0, 24) };
  }

  if (type === "text") {
    return {
      ...common,
      type,
      text: typeof raw.text === "string" ? (project ? raw.text : raw.text.slice(0, 2000)) : "",
      ...(Number.isFinite(raw.letterSpacing) ? { letterSpacing: Number(raw.letterSpacing) } : {}),
      ...(Number.isFinite(raw.lineHeight) ? { lineHeight: Number(raw.lineHeight) } : {}),
      textAlign: raw.textAlign === "center" || raw.textAlign === "right" ? raw.textAlign : "left",
      fontSize: Math.max(12, Math.min(240, finite(raw.fontSize, 32))),
      font: isTextFont(raw.font) ? raw.font : "hand",
    };
  }

  if (type === "web") {
    const url = safeWebUrl(raw.url);
    return url ? { ...common, type, url } : null;
  }

  if (type === "image") {
    const src = typeof raw.src === "string" ? raw.src : "";
    if (!isImageSrc(src)) return null;
    return {
      ...common,
      type,
      src,
      name: typeof raw.name === "string" ? raw.name.slice(0, 40) : "图片",
    };
  }

  if (type === "video") {
    const src = typeof raw.src === "string" ? raw.src : "";
    const provider = raw.provider;
    if (provider === "file" || !isVideoProvider(provider) || !isVideoSrc(src, provider)) return null;
    return {
      ...common,
      type,
      src,
      provider,
      name: typeof raw.name === "string" ? raw.name.slice(0, 40) : "视频",
    };
  }

  return { ...common, type };
}

function isVideoProvider(value: unknown): value is VideoProvider {
  return value === "file" || value === "youtube" || value === "bilibili" || value === "direct";
}

function clampWidth(value: number) {
  return Math.max(0.6, Math.min(18, value));
}

export function sanitizeElements(value: unknown, project = false): SceneElement[] | null {
  if (!Array.isArray(value)) return null;
  const elements = value.flatMap((item) => {
    const element = sanitizeElement(item, project);
    return element ? [element] : [];
  });
  return project ? elements : elements.slice(0, 2000);
}

export function sanitizeSketch(value: unknown, project = false): StoredSketch | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const elements = sanitizeElements(raw.elements, project);
  if (!elements) return null;
  const viewRaw = raw.view;
  const viewRecord =
    viewRaw && typeof viewRaw === "object" ? (viewRaw as Record<string, unknown>) : {};
  const frame = isFrame(raw.frame) ? raw.frame : "free";
  const pages = normalizePages(raw.pages, frame);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : crypto.randomUUID(),
    name: typeof raw.name === "string" && raw.name.trim() ? raw.name.slice(0, 40) : "未命名草稿",
    paper: isPaper(raw.paper) ? raw.paper : "plain",
    sheet: normalizeSheet(raw.sheet, paperColor(isPaper(raw.paper) ? raw.paper : "plain")),
    frame,
    pages,
    columns: normalizeColumns(raw.columns),
    activePageId: normalizeActivePage(raw.activePageId, pages),
    note: cleanNote(raw.note),
    paletteId: paletteById(typeof raw.paletteId === "string" ? raw.paletteId : null)?.id ?? null,
    updatedAt: finite(raw.updatedAt, Date.now()),
    elements,
    view: {
      x: finite(viewRecord.x),
      y: finite(viewRecord.y),
      zoom: Math.max(0.05, Math.min(5, finite(viewRecord.zoom, 1))),
    },
  };
}

export function readAlbum(): AlbumFile | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(ALBUM_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    if (!Array.isArray(record.sketches)) return null;
    const sketches = record.sketches.flatMap((item) => {
      const sketch = sanitizeSketch(item);
      return sketch ? [sketch] : [];
    });
    if (!sketches.length) return null;
    const activeId =
      typeof record.activeId === "string" && sketches.some((sketch) => sketch.id === record.activeId)
        ? record.activeId
        : sketches[0].id;
    return { version: 1, activeId, sketches };
  } catch {
    return null;
  }
}

export function writeAlbum(album: AlbumFile) {
  localStorage.setItem(ALBUM_KEY, JSON.stringify(album));
}

export function formatWhen(timestamp: number) {
  const diff = Date.now() - timestamp;
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < 45_000) return "刚刚";
  if (diff < hour) return `${Math.max(1, Math.round(diff / minute))} 分钟前`;
  if (diff < day) return `${Math.max(1, Math.round(diff / hour))} 小时前`;
  if (diff < 2 * day) return "昨天";
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Taipei",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}
