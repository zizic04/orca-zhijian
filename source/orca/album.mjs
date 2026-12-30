import { sanitizeSketch } from "../lib/editor/storage.ts";
import blank from "./blank.zhijian";

// A file always contains the entire album. Never fall back to the website's
// localStorage, including when the user creates a zero-byte file in Finder.
export function readFile(text) {
  let data = text.trim() ? JSON.parse(text) : blank;
  if (data?.version !== 1) throw Error("画布版本不兼容");
  if (data.app === "zhijian" && Array.isArray(data.elements)) {
    data = { ...blank, sketches: [{ ...blank.sketches[0], ...data, id: "first" }] };
  }
  if (data.app !== "zhijian-album" || !Array.isArray(data.sketches) || !data.sketches.length)
    throw Error("未找到纸间画布");
  const ids = new Set();
  const sketches = data.sketches.map((raw) => {
    const sketch = sanitizeSketch(raw, true);
    if (!sketch || !raw.id || ids.has(raw.id) || sketch.id !== raw.id ||
        sketch.elements.length !== raw.elements.length ||
        (raw.pages && raw.pages.length !== sketch.pages.length) ||
        sketch.elements.some((el, i) => el.points && el.points.length !== raw.elements[i].points.length)) {
      throw Error("画布有损坏或包含不支持的元素");
    }
    ids.add(sketch.id);
    return sketch;
  });
  if (!ids.has(data.activeId)) throw Error("找不到当前草稿");
  return { version: 1, activeId: data.activeId, sketches };
}

export function serialize(album) {
  return JSON.stringify({ app: "zhijian-album", ...album }) + "\n";
}

// Pan, zoom and font metrics belong to the view. They must never dirty a file
// just because the window, display or available glyphs changed.
function content(sketch) {
  if (!sketch) return null;
  const { updatedAt, view, elements, ...rest } = sketch;
  return JSON.stringify({ ...rest, elements: elements.map(el =>
    el.type === "text" ? { ...el, width: undefined, height: undefined } : el) });
}
export function signature(album) {
  return JSON.stringify([album.activeId, ...album.sketches.map(content)]);
}

// Reconcile independent sheets by stable id. If both versions of one sheet
// changed, preserve the other drawing as a separate sheet, including its notes.
export function mergeFiles(base, outside, mine) {
  if (base === mine || mine === outside) return outside;
  if (outside === base) return mine;
  const [original, theirs, ours] = [base, outside, mine].map(readFile);
  const index = file => new Map(file.sketches.map(s => [s.id, s]));
  const [before, external, local] = [original, theirs, ours].map(index);
  const sketches = [];
  for (const id of new Set([...local.keys(), ...external.keys()])) {
    const a = local.get(id), b = external.get(id);
    const initial = content(before.get(id)), left = content(a), right = content(b);
    if (left === initial) {
      if (b) sketches.push(b);
    } else if (right === initial || left === right) {
      if (a) sketches.push(a);
    } else {
      if (a) sketches.push(a);
      if (b) sketches.push({ ...b, id: crypto.randomUUID(), name: ("外部副本 · " + b.name).slice(0,40) });
    }
  }
  if (!sketches.length) return mine;
  const activeId = sketches.find(s => s.id === ours.activeId)?.id ?? sketches[0].id;
  return serialize({ version: 1, activeId, sketches });
}
