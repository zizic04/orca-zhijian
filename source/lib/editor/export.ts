import { loadSceneFonts } from "./font";
import { download } from "./download";
import { elementsBounds } from "./geometry";
import { frameById } from "./palette";
import { primeImages, renderScene } from "./render";
import type { SketchEngine } from "./engine";

function safeName(name: string) {
  const cleaned = name.replace(/[\\/:*?"<>|]+/g, "").trim();
  return (cleaned || "纸间草稿").slice(0, 40);
}

export async function exportPng(engine: SketchEngine) {
  await loadSceneFonts(engine.elements);
  await document.fonts.ready;
  engine.remeasureText();
  const placed = engine.placedPages();
  const page = placed.find((item) => item.id === engine.activePageId) ?? placed[0];
  const bounds = elementsBounds(engine.elements);
  const canvas = document.createElement("canvas");
  let cssWidth = engine.width || 960;
  let cssHeight = engine.height || 640;
  let view = { ...engine.view };
  if (page) {
    const frame = frameById(page.frame);
    cssWidth = frame.exportWidth;
    cssHeight = frame.exportHeight;
    const zoom = cssWidth / page.box.width;
    view = {
      zoom,
      x: -page.box.x * zoom,
      y: -page.box.y * zoom,
    };
  } else if (bounds && bounds.width > 0 && bounds.height > 0) {
    const minSide = 720;
    let padX = 80;
    let padY = 80;
    cssWidth = bounds.width + padX * 2;
    cssHeight = bounds.height + padY * 2;
    if (cssWidth < minSide) {
      padX += (minSide - cssWidth) / 2;
      cssWidth = bounds.width + padX * 2;
    }
    if (cssHeight < minSide) {
      padY += (minSide - cssHeight) / 2;
      cssHeight = bounds.height + padY * 2;
    }
    view = {
      x: padX - bounds.x,
      y: padY - bounds.y,
      zoom: 1,
    };
  }
  let dpr = 2;
  if (cssWidth * dpr > 4096) dpr = 4096 / cssWidth;
  if (cssHeight * dpr > 4096) dpr = Math.min(dpr, 4096 / cssHeight);
  dpr = Math.max(1, dpr);
  canvas.width = Math.max(1, Math.round(cssWidth * dpr));
  canvas.height = Math.max(1, Math.round(cssHeight * dpr));
  await primeImages(engine.elements);
  renderScene({
    canvas,
    dpr,
    width: cssWidth,
    height: cssHeight,
    elements: engine.elements,
    preview: null,
    view,
    paper: engine.paper,
    sheet: engine.sheet,
    frame: engine.frame,
    sheets: page
      ? [
          {
            id: page.id,
            label: frameById(page.frame).label,
            box: page.box,
            active: true,
          },
        ]
      : [],
    orphans: false,
    selection: new Set(),
    marquee: null,
    hideId: null,
    hoverId: null,
    pointer: null,
    tool: "select",
    style: engine.style,
    showUi: false,
  });
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) {
    engine.showToast("这张图没能画出来");
    return;
  }
  download(blob, `${safeName(engine.sketchName)}.png`);
}

export function exportJson(engine: SketchEngine) {
  const blob = new Blob([JSON.stringify(engine.toDocument(), null, 2)], {
    type: "application/json",
  });
  download(blob, `${safeName(engine.sketchName)}.json`);
}
