import { lineHeightOf, measureText } from "./font";
import { safeWebUrl } from "./web";
import { EraserSweep } from "./eraser";
import { isImageSrc, isVideoSrc, parseVideoUrl } from "./media";
import { recognizeDraw } from "./recognize";
import {
  cloneElement,
  cloneElements,
  constrainAngle,
  containsBox,
  elementBounds,
  elementsBounds,
  handlePositions,
  MAX_LINE_NODES,
  segmentMidpoint,
  hitsElement,
  inBox,
  mapPoint,
  resizeBox,
  scaleElement,
  sameElements,
  screenToWorld,
  maxCornerRadius,
  translateElement,
  uid,
  worldToScreen,
  clamp,
} from "./geometry";
import {
  defaultStyle,
  TOOL_KEYS,
  frameById,
  INSTRUMENTS,
  isFrame,
  isPageFrame,
  isPaper,
  layoutPages,
  MAX_PAGES,
  normalizeActivePage,
  normalizeColumns,
  cleanNote,
  normalizePages,
  normalizeSheet,
  pagesBounds,
  paletteById,
  paperColor,
} from "./palette";
import { pairPages, type MorphPlan } from "./morph";
import { sampleElements } from "./sample";
import { stickerById } from "./stickers";
import { readAlbum, sanitizeElements, writeAlbum } from "./storage";
import type {
  AlbumFile,
  Box,
  DrawStyle,
  Handle,
  FrameId,
  PageEffect,
  Paper,
  SheetPage,
  Point,
  SceneElement,
  SketchMeta,
  StoredSketch,
  TextFont,
  Tool,
  View,
} from "./types";

export type Mods = {
  shift: boolean;
  alt: boolean;
  button: number;
  pressure?: number;
};

type Gesture =
  | { type: "none" }
  | { type: "pan"; lastX: number; lastY: number }
  | { type: "pinch" }
  | { type: "marquee"; origin: Point; base: Set<string> }
  | {
      type: "move";
      originScreen: Point;
      originWorld: Point;
      starts: Map<string, SceneElement>;
      moved: boolean;
      toggleOffId: string | null;
      originals?: Set<string>;
    }
  | { type: "resize"; id: string; handle: Handle; start: SceneElement }
  | { type: "scale"; handle: Handle; from: Box; starts: Map<string, SceneElement> }
  | { type: "endpoint"; id: string; index: number; start: SceneElement }
  | { type: "create"; originWorld: Point; frame?: boolean }
  | { type: "draw" }
  | { type: "erase"; sweep: EraserSweep }
  | { type: "laser" }
  | { type: "lasso" };

const MAX_SKETCHES = 30;

type HistorySnap = {
  elements: SceneElement[];
  pages: SheetPage[];
  columns: number;
  activePageId: string | null;
  sheetNote: string;
};

function blankSketch(name = "未命名草稿"): StoredSketch {
  return {
    id: uid(),
    name,
    paper: "dots",
    sheet: "#ffffff",
    frame: "free",
    pages: [],
    columns: 3,
    activePageId: null,
    note: "",
    paletteId: null,
    updatedAt: Date.now(),
    elements: [],
    view: { x: 0, y: 0, zoom: 1 },
  };
}

export class SketchEngine {
  elements: SceneElement[] = [];
  selection = new Set<string>();
  // A new item stays selected for shortcuts. Only an explicit pick opens its inspector.
  private inspected: Set<string> | null = null;
  get inspectingSelection() {
    return this.inspected === this.selection && this.selection.size > 0 && !this.editingTextId && this.tool === "select";
  }
  view: View = { x: 0, y: 0, zoom: 1 };
  tool: Tool = "select";
  toolLocked = false;
  style: DrawStyle = { ...defaultStyle };
  paper: Paper = "plain";
  sheet = "#ffffff";
  frame: FrameId = "free";
  pages: SheetPage[] = [];
  columns = 3;
  activePageId: string | null = null;
  sheetNote = "";
  paletteId: string | null = null;
  private stickerShift = 0;
  sketchName = "未命名草稿";
  activeId = "";
  album: SketchMeta[] = [];
  preview: SceneElement | null = null;
  marquee: Box | null = null;
  hoverId: string | null = null;
  hoverHandle: string | null = null;
  pointer: Point | null = null;
  playingId: string | null = null;
  laser: { x: number; y: number; at: number }[] = [];
  eraserMode: "object" | "partial" = "object";
  eraserSize = 24;
  private eraseMarks = new Map<string, number>();
  readonly erasing: ReadonlyMap<string, number> = this.eraseMarks;
  eraserTrail: { x: number; y: number; at: number }[] = [];

  setEraserMode(mode: "object" | "partial") {
    if (mode === this.eraserMode) return;
    if (this.gesture.type === "erase") this.cancelGesture();
    this.eraserMode = mode;
    this.eraserTrail = [];
    this.emit();
  }

  setEraserSize(size: number) {
    if (!Number.isFinite(size)) return;
    this.eraserSize = clamp(Math.round(size), 4, 160);
    this.emit();
  }

  lasso: Point[] | null = null;
  editingTextId: string | null = null;
  canUndo = false;
  canRedo = false;
  toast: string | null = null;
  space = false;
  panning = false;
  width = 0;
  height = 0;

  private file: AlbumFile = { version: 1, activeId: "", sketches: [] };
  private past: HistorySnap[] = [];
  private future: HistorySnap[] = [];
  private pending: HistorySnap | null = null;
  private gesture: Gesture = { type: "none" };
  private listeners = new Set<() => void>();
  loaded = false;
  showWelcome = false;
  private viewPinned = false;
  private framing = false;
  private frameTarget: "page" | "board" = "page";
  private flight: {
    from: View;
    to: View;
    start: number;
    duration: number;
    kind: "glide" | "fade" | "morph";
    morph: MorphPlan | null;
  } | null = null;
  // Presenting has its own camera and page cursor. Orca persists the editor view on edits.
  private presentation: {
    index: number;
    width: number;
    height: number;
    pages: ReturnType<typeof layoutPages>;
    bounds: Box | null;
    effect: PageEffect;
    transition: {
      direction: -1 | 1;
      start: number;
      effect: PageEffect;
      morph: MorphPlan | null;
    } | null;
  } | null = null;
  private stage = { top: 76, right: 20, bottom: 200, left: 84 };
  private saveTimer = 0;
  private toastTimer = 0;
  private emitFrame = 0;
  private textSnapshot: HistorySnap | null = null;
  private pointers = new Map<number, Point>();
  private swallow = false;
  private pinch: { dist: number; zoom: number; world: Point } | null = null;
  private lifecycleBound = false;
  private nudgeOpen = false;

  // In Orca each editor owns exactly one album. It never reads the browser album.
  constructor(readonly project?: { album: AlbumFile; write: (file: AlbumFile) => void }) {}

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  boot() {
    if (!this.loaded) {
      this.loaded = true;
      this.readStorage();
      if (!this.project) this.bindLifecycle();
    }
    this.emit();
  }

  poke() {
    this.emitSoon();
  }

  private emitSoon() {
    if (typeof requestAnimationFrame === "undefined") {
      this.emit();
      return;
    }
    if (this.emitFrame) return;
    this.emitFrame = requestAnimationFrame(() => {
      this.emitFrame = 0;
      this.emit();
    });
  }

  gestureIdle() {
    return this.gesture.type === "none";
  }

  setTool(tool: Tool) {
    if (this.editingTextId) return;
    if (!this.gestureIdle()) this.cancelGesture();
    this.showWelcome = false;
    if (tool !== "select" && tool !== "hand") this.selection.clear();
    if (tool !== "select") this.inspected = null;
    this.tool = tool;
    this.hoverHandle = null;
    this.hoverId = null;
    this.emit();
  }

  toggleLock() {
    this.toolLocked = !this.toolLocked;
    this.showToast(this.toolLocked ? "连续绘制已开启 · Q 解锁" : "画完图形或写完字后回到选择");
  }

  // A cancelled drag must never become a new undo step or a partial stroke.
  private rollbackGesture() {
    this.eraseMarks.clear();
    this.eraserTrail = [];
    this.cancelChange();
    if (this.gesture.type === "move" && this.gesture.originals) this.selection = this.gesture.originals;
    this.preview = null;
    this.marquee = null;
    this.lasso = null;
    this.laser = [];
    this.panning = false;
    this.pinch = null;
    this.gesture = { type: "none" };
    for (const id of this.selection) {
      if (!this.elements.some((element) => element.id === id)) this.selection.delete(id);
    }
  }

  cancelGesture(pointerId?: number) {
    if (pointerId !== undefined && !this.pointers.has(pointerId)) return;
    this.rollbackGesture();
    this.space = false;
    this.nudgeOpen = false;
    this.swallow = false;
    this.pointers.clear();
    this.pointer = null;
    this.emit();
  }

  setPaper(paper: Paper) {
    if (this.paper === paper && (paper !== "night" || this.sheet === "#1b1815")) return;
    const leavingNight = this.paper === "night" && paper !== "night";
    this.paper = paper;
    if (paper === "night") this.sheet = "#1b1815";
    else if (leavingNight && this.sheet === "#1b1815") this.sheet = paperColor(paper);
    this.paletteId = null;
    this.scheduleSave();
    this.emit();
  }

  setSheet(color: string) {
    const next = normalizeSheet(color, this.sheet);
    if (next === this.sheet) return;
    this.sheet = next;
    this.paletteId = null;
    this.scheduleSave();
    this.emit();
  }

  setFrame(id: FrameId) {
    if (!isFrame(id)) return;
    if (id === "free") {
      this.clearPages();
      return;
    }
    if (this.activePageId) this.setActiveFrame(id);
    else this.addPage(id);
  }

  addPage(frame: FrameId) {
    if (!isPageFrame(frame)) return;
    if (this.pages.length >= MAX_PAGES) {
      this.showToast("这一张已经排了 24 页");
      return;
    }
    const id = uid();
    const carried = this.pages.length === 0 ? this.sheetNote : "";
    this.relayout(() => {
      this.pages = [...this.pages, { id, frame, note: carried, effect: "glide" }];
      this.activePageId = id;
      if (carried) this.sheetNote = "";
    }, "page");
  }

  setActiveFrame(frame: FrameId) {
    if (!isPageFrame(frame)) return;
    const current = this.pages.find((page) => page.id === this.activePageId);
    if (!current) {
      this.addPage(frame);
      return;
    }
    if (current.frame === frame) {
      this.focusPage(current.id);
      return;
    }
    this.relayout(() => {
      this.pages = this.pages.map((page) => (page.id === current.id ? { ...page, frame } : page));
    }, "page");
  }

  /** Give every page the active page's size. */
  unifyFrames() {
    const current = this.pages.find((page) => page.id === this.activePageId);
    if (!current || this.pages.every((page) => page.frame === current.frame)) return;
    this.relayout(() => {
      this.pages = this.pages.map((page) => ({ ...page, frame: current.frame }));
    }, "board");
    this.showToast(`每页都改成了 ${frameById(current.frame).label}`);
  }

  focusPage(id: string) {
    const page = this.pages.find((item) => item.id === id);
    if (!page) return;
    const previous = this.activePageId;
    this.activePageId = id;
    this.frame = page.frame;
    this.framing = true;
    this.frameTarget = "page";
    this.presentFrame(previous);
    this.scheduleSave();
    this.emit();
  }

  setPageEffect(kind: PageEffect) {
    if (this.presentation) {
      this.presentation.effect = kind;
      this.emit();
      return;
    }
    const current = this.pages.find((page) => page.id === this.activePageId);
    if (!current || current.effect === kind) return;
    this.pages = this.pages.map((page) => (page.id === current.id ? { ...page, effect: kind } : page));
    this.scheduleSave();
    this.emit();
  }

  private pageEffect(): PageEffect {
    return this.pages.find((page) => page.id === this.activePageId)?.effect ?? "glide";
  }

  stepPage(direction: -1 | 1) {
    if (this.pages.length < 2) {
      this.showToast("先加两页，才能在卡片之间过渡");
      return;
    }
    const index = this.pages.findIndex((page) => page.id === this.activePageId);
    const start = index < 0 ? 0 : index;
    const next = (start + direction + this.pages.length) % this.pages.length;
    const page = this.pages[next];
    if (page) this.focusPage(page.id);
  }

  startPresentation() {
    if (this.presentation) return;
    this.presentation = {
      index: 0, width: this.width, height: this.height,
      pages: this.placedPages(),
      bounds: this.pages.length ? null : elementsBounds(this.elements),
      effect: "glide", transition: null,
    };
    this.emit();
  }

  stopPresentation() {
    if (!this.presentation) return;
    // Ignore the temporary fullscreen resize when the original viewport is restored.
    this.width = this.presentation.width;
    this.height = this.presentation.height;
    this.presentation = null;
    this.emit();
  }

  get presentationIndex() {
    return this.presentation?.index ?? 0;
  }

  get presentationPageId() {
    return this.presentation?.pages[this.presentationIndex]?.id ?? null;
  }

  get presentationEffect() {
    return this.presentation?.effect ?? "glide";
  }

  presentationView(index = this.presentationIndex): View {
    const deck = this.presentation;
    if (!deck) return this.view;
    const box = deck.pages[index]?.box ?? deck.bounds;
    return box ? this.boxView(box, { top: 28, left: 36, right: 36, bottom: 64 }) : this.view;
  }

  turnPage(direction: -1 | 1) {
    const deck = this.presentation;
    if (!deck) {
      const index = this.pages.findIndex((page) => page.id === this.activePageId);
      const page = this.pages[Math.max(0, index) + direction];
      if (page) this.focusPage(page.id);
      return;
    }
    const from = deck.pages[deck.index];
    const to = deck.pages[deck.index + direction];
    if (!from || !to) return;
    deck.index += direction;
    const effect = this.presentationEffect;
    deck.transition = {
      direction, effect, start: performance.now(),
      morph: effect === "morph" ? pairPages(this.elements, from.box, to.box) : null,
    };
    this.emit();
  }

  flightKind() {
    return this.flight?.kind ?? null;
  }

  /** Start and end views of a glide in progress, so the canvas can slide one snapshot instead of repainting. */
  glideEnds(): { from: View; to: View } | null {
    const flight = this.flight;
    if (this.presentation || !flight || flight.kind !== "glide") return null;
    return { from: flight.from, to: flight.to };
  }

  stepFlight(now: number):
    | { kind: "fade" | "slide"; from: View; to: View; t: number; fromId?: string; toId?: string; direction?: -1 | 1 }
    | { kind: "morph"; t: number; fromView: View; toView: View; plan: MorphPlan }
    | null {
    const deck = this.presentation;
    const transition = deck?.transition;
    const flight = this.flight;
    const timer = deck ? transition : flight;
    if (!timer) return null;
    const duration = "duration" in timer ? timer.duration : timer.effect === "morph" ? 1040 : timer.effect === "fade" ? 760 : 360;
    const raw = clamp((now - timer.start) / duration, 0, 1);
    const t = raw < 0.5 ? 4 * raw * raw * raw : 1 - (-2 * raw + 2) ** 3 / 2;
    if (deck && transition) {
      if (raw >= 1) {
        deck.transition = null;
        return null;
      }
      const previous = deck.index - transition.direction;
      const from = this.presentationView(previous);
      const to = this.presentationView();
      if (transition.morph) {
        return { kind: "morph", t, fromView: from, toView: to, plan: transition.morph };
      }
      return {
        kind: transition.effect === "fade" ? "fade" : "slide", from, to, t,
        direction: transition.direction, fromId: deck.pages[previous].id, toId: deck.pages[deck.index].id,
      };
    }
    if (!flight) return null;
    if (flight.kind === "glide") {
      this.view = {
        zoom: flight.from.zoom + (flight.to.zoom - flight.from.zoom) * t,
        x: flight.from.x + (flight.to.x - flight.from.x) * t,
        y: flight.from.y + (flight.to.y - flight.from.y) * t,
      };
      this.emitSoon();
    }
    if (raw >= 1) {
      this.view = flight.to;
      this.flight = null;
      this.emitSoon();
      return null;
    }
    if (flight.kind === "fade") return { kind: "fade", from: flight.from, to: flight.to, t };
    if (flight.kind === "morph" && flight.morph) {
      return { kind: "morph", t, fromView: flight.from, toView: flight.to, plan: flight.morph };
    }
    return null;
  }

  removeActivePage() {
    if (!this.activePageId) return;
    const id = this.activePageId;
    const leaving = this.pages.find((page) => page.id === id);
    const remain = this.pages.length - 1;
    this.relayout(() => {
      this.pages = this.pages.filter((page) => page.id !== id);
      this.activePageId = this.pages[this.pages.length - 1]?.id ?? null;
      if (!this.pages.length && leaving?.note.trim()) this.sheetNote = leaving.note;
    }, remain > 1 ? "board" : "page");
  }

  setColumns(count: number) {
    const next = Math.max(1, Math.min(6, Math.round(count)));
    if (next === this.columns) {
      this.showAllPages();
      return;
    }
    this.relayout(() => {
      this.columns = next;
    }, "board");
  }

  showAllPages() {
    if (!this.pages.length) return;
    this.framing = true;
    this.frameTarget = "board";
    this.presentFrame();
    this.emit();
  }

  clearPages() {
    if (!this.pages.length) {
      this.frame = "free";
      this.framing = false;
      this.emit();
      return;
    }
    const kept =
      this.pages.find((page) => page.id === this.activePageId)?.note ??
      this.pages.find((page) => page.note.trim())?.note ??
      "";
    this.beginChange();
    this.pages = [];
    this.activePageId = null;
    this.frame = "free";
    this.framing = false;
    if (kept.trim()) this.sheetNote = kept;
    this.commitChange();
    this.emit();
  }

  placedPages() {
    return layoutPages(this.pages, this.columns);
  }

  sheetViews() {
    return this.placedPages().map((page, index) => ({
      id: page.id,
      label: `${index + 1} ${frameById(page.frame).label}`,
      box: page.box,
      active: page.id === this.activePageId,
    }));
  }

  setStage(next: { top: number; right: number; bottom: number; left: number }) {
    if (this.presentation) return;
    const current = this.stage;
    if (
      Math.abs(current.top - next.top) < 0.5 &&
      Math.abs(current.right - next.right) < 0.5 &&
      Math.abs(current.bottom - next.bottom) < 0.5 &&
      Math.abs(current.left - next.left) < 0.5
    ) {
      return;
    }
    this.stage = next;
    if (this.flight) {
      const target = this.frameView();
      if (target) this.flight.to = target;
      return;
    }
    if (!this.framing) return;
    this.fitFrame();
    this.scheduleSave();
    this.emit();
  }

  applyPalette(id: string) {
    const palette = paletteById(id);
    if (!palette) return;
    this.paletteId = palette.id;
    this.paper = palette.paper;
    this.sheet = palette.sheet;
    const selected = this.selected();
    if (selected.length) {
      this.beginChange();
      for (const element of selected) element.stroke = palette.stroke;
      this.commitChange();
    }
    this.style = { ...this.style, stroke: palette.stroke };
    this.scheduleSave();
    this.emit();
  }

  private fitFrame() {
    const next = this.frameView();
    if (next) this.view = next;
  }

  private frameView(): View | null {
    if (this.width <= 0 || this.height <= 0) return null;
    const placed = this.placedPages();
    const box =
      this.frameTarget === "board"
        ? pagesBounds(placed)
        : (placed.find((page) => page.id === this.activePageId)?.box ?? null);
    return box ? this.boxView(box, this.stage) : null;
  }

  private boxView(box: Box, stage: typeof this.stage): View {
    const pad = 20;
    const left = Math.max(0, stage.left);
    const top = Math.max(0, stage.top);
    const right = Math.max(0, stage.right);
    const bottom = Math.max(0, stage.bottom);
    const roomWidth = Math.max(80, this.width - left - right - pad * 2);
    const roomHeight = Math.max(80, this.height - top - bottom - pad * 2);
    const zoom = Math.max(0.05, Math.min(roomWidth / box.width, roomHeight / box.height, 2));
    const stageX = left + (this.width - left - right) / 2;
    const stageY = top + (this.height - top - bottom) / 2;
    return {
      zoom,
      x: stageX - (box.x + box.width / 2) * zoom,
      y: stageY - (box.y + box.height / 2) * zoom,
    };
  }

  private presentFrame(fromPageId?: string | null) {
    const next = this.frameView();
    if (!next) return;
    const effect = this.pageEffect();
    const plan = effect === "morph" ? this.morphPlan(fromPageId) : null;
    const morphing =
      plan &&
      (!this.viewsClose(this.view, next) || plan.pairs.length > 0 || plan.leaving.length > 0 || plan.arriving.length > 0);
    if (!morphing && this.viewsClose(this.view, next)) {
      this.view = next;
      this.flight = null;
      return;
    }
    const now = typeof performance === "undefined" ? Date.now() : performance.now();
    if (morphing && plan) {
      this.flight = { from: { ...this.view }, to: next, start: now, duration: 1040, kind: "morph", morph: plan };
      return;
    }
    this.flight = {
      from: { ...this.view },
      to: next,
      start: now,
      duration: effect === "fade" ? 760 : 820,
      kind: effect === "fade" ? "fade" : "glide",
      morph: null,
    };
  }

  private morphPlan(fromPageId?: string | null) {
    if (this.frameTarget !== "page") return null;
    if (!fromPageId || fromPageId === this.activePageId) return null;
    const placed = this.placedPages();
    const fromPage = placed.find((page) => page.id === fromPageId);
    const toPage = placed.find((page) => page.id === this.activePageId);
    if (!fromPage || !toPage) return null;
    return pairPages(this.elements, fromPage.box, toPage.box);
  }

  private viewsClose(left: View, right: View) {
    return (
      Math.abs(left.zoom - right.zoom) < 0.012 &&
      Math.abs(left.x - right.x) < 1.5 &&
      Math.abs(left.y - right.y) < 1.5
    );
  }

  private cancelFlight() {
    if (!this.flight) return;
    if (this.flight.kind === "fade" || this.flight.kind === "morph") this.view = this.flight.to;
    this.flight = null;
  }

  private relayout(mutate: () => void, target: "page" | "board") {
    this.beginChange();
    const before = this.placedPages();
    mutate();
    this.syncFrameFromActive();
    this.moveElementsWithPages(before, this.placedPages());
    this.commitChange();
    this.framing = this.pages.length > 0;
    this.frameTarget = target;
    this.presentFrame();
    this.emit();
  }

  private syncFrameFromActive() {
    if (this.activePageId && !this.pages.some((page) => page.id === this.activePageId)) {
      this.activePageId = this.pages[0]?.id ?? null;
    }
    this.frame = this.pages.find((page) => page.id === this.activePageId)?.frame ?? "free";
  }

  private moveElementsWithPages(
    before: { id: string; box: Box }[],
    after: { id: string; box: Box }[],
  ) {
    const delta = new Map<string, { dx: number; dy: number }>();
    for (const prev of before) {
      const next = after.find((page) => page.id === prev.id);
      if (!next) continue;
      const dx = next.box.x - prev.box.x;
      const dy = next.box.y - prev.box.y;
      if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) delta.set(prev.id, { dx, dy });
    }
    if (!delta.size) return;
    for (const element of this.elements) {
      const bounds = elementBounds(element);
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const home = before.find((page) => inBox(center, page.box));
      const move = home ? delta.get(home.id) : undefined;
      if (move) translateElement(element, move.dx, move.dy);
    }
  }

  private pageAt(world: Point) {
    return this.placedPages().find((page) => inBox(world, page.box)) ?? null;
  }

  private notePage(world: Point) {
    const page = this.pageAt(world);
    if (!page || page.id === this.activePageId) return;
    this.activePageId = page.id;
    this.frame = page.frame;
  }

  placeSticker(id: string, at?: Point) {
    const sticker = stickerById(id);
    if (!sticker) return;
    const copies = sticker.elements.map((element) => {
      const copy = cloneElement(element);
      copy.id = uid();
      copy.seed = Math.floor(Math.random() * 1_000_000_000);
      return copy;
    });
    const bounds = elementsBounds(copies);
    if (!bounds) return;
    const nudge = at ? 0 : this.stickerShift;
    if (!at) this.stickerShift = (this.stickerShift + 22) % 110;
    const target = at ?? {
      x: (this.width / 2 - this.view.x) / this.view.zoom + nudge,
      y: (this.height / 2 - this.view.y) / this.view.zoom + nudge,
    };
    const dx = target.x - (bounds.x + bounds.width / 2);
    const dy = target.y - (bounds.y + bounds.height / 2);
    for (const element of copies) translateElement(element, dx, dy);
    this.beginChange();
    this.elements = [...this.elements, ...copies];
    this.selection = new Set(copies.map((element) => element.id));
    this.tool = "select";
    this.commitChange();
    this.emit();
  }

  rename(name: string) {
    const next = name.slice(0, 40);
    if (next === this.sketchName) return;
    this.sketchName = next;
    this.scheduleSave();
    this.emit();
  }

  // Slider drags show live feedback but produce a single undo step.
  private adjustingStyle = false;
  beginStyleDrag() {
    if (this.selection.size && this.gestureIdle() && !this.editingTextId) {
      this.beginChange();
      this.adjustingStyle = true;
    }
  }

  endStyleDrag() {
    if (!this.adjustingStyle) return;
    this.adjustingStyle = false;
    this.commitChange();
    this.emit();
  }

  applyStyle(patch: Partial<DrawStyle>) {
    const next = { ...this.style, ...patch };
    const applied: Partial<DrawStyle> = { ...patch };
    if (patch.instrument) {
      const preset = INSTRUMENTS[patch.instrument];
      if (patch.roughness === undefined) {
        next.roughness = preset.roughness;
        applied.roughness = preset.roughness;
      }
      if (patch.strokeWidth === undefined) {
        next.strokeWidth = preset.strokeWidth;
        applied.strokeWidth = preset.strokeWidth;
      }
    }
    if (
      patch.fill &&
      patch.fill !== "transparent" &&
      this.style.fillStyle === "none" &&
      patch.fillStyle === undefined
    ) {
      next.fillStyle = "hachure";
      applied.fillStyle = "hachure";
    }
    if (patch.fillStyle && patch.fillStyle !== "none" && next.fill === "transparent") {
      next.fill = next.stroke;
      applied.fill = next.stroke;
    }
    this.style = next;
    const selected = this.selected();
    if (selected.length) {
      if (!this.editingTextId) this.beginChange();
      for (const element of selected) {
        if (applied.stroke !== undefined) element.stroke = applied.stroke;
        if (applied.fill !== undefined) element.fill = applied.fill;
        if (applied.fillStyle !== undefined) element.fillStyle = applied.fillStyle;
        if (applied.strokeWidth !== undefined) element.strokeWidth = applied.strokeWidth;
        if (applied.roughness !== undefined) element.roughness = applied.roughness;
        if (applied.opacity !== undefined) element.opacity = applied.opacity;
        if (applied.instrument !== undefined) element.instrument = applied.instrument;
        if (applied.fillGap !== undefined) element.fillGap = applied.fillGap;
        if (applied.strokeStyle !== undefined && ["rect","diamond","ellipse","line","arrow"].includes(element.type))
          element.strokeStyle = applied.strokeStyle;
        if (applied.cornerRadius !== undefined && (element.type === "rect" || element.type === "diamond"))
          element.cornerRadius = clamp(applied.cornerRadius, 0, maxCornerRadius(element));
        if (applied.textAlign !== undefined && element.type === "text") element.textAlign = applied.textAlign;
      }
      if (this.editingTextId) this.scheduleSave();
      else if (!this.adjustingStyle) this.commitChange();
    }
    this.emit();
  }

  setFontSize(fontSize: number) {
    const size = clamp(fontSize, 14, 240);
    this.style = { ...this.style, fontSize: size };
    const selected = this.selected().filter((element) => element.type === "text");
    if (!selected.length) { this.emit(); return; }
    if (!this.editingTextId) this.beginChange();
    for (const element of selected) {
      if (element.type !== "text") continue;
      element.fontSize = size;
      const measured = measureText(element.text || "写", size, element.font, element);
      element.width = measured.width;
      element.height = measured.height;
    }
    if (this.editingTextId) this.scheduleSave();
    else if (!this.adjustingStyle) this.commitChange();
    this.emit();
  }

  /** 字距 / 行距 for the selected text, and for text written next. */
  setTextSpacing(patch: { letterSpacing?: number; lineHeight?: number }) {
    this.style = { ...this.style, ...patch };
    const selected = this.selected().filter((element) => element.type === "text");
    if (!selected.length) {
      this.emit();
      return;
    }
    const editing = Boolean(this.editingTextId);
    if (!editing) this.beginChange();
    for (const element of selected) {
      if (element.type !== "text") continue;
      if (patch.letterSpacing !== undefined) element.letterSpacing = clamp(patch.letterSpacing, -0.2, 1.5);
      if (patch.lineHeight !== undefined) element.lineHeight = clamp(patch.lineHeight, 0.8, 3);
      const measured = measureText(element.text || "写", element.fontSize, element.font, element);
      element.width = measured.width;
      element.height = measured.height;
    }
    if (!editing && !this.adjustingStyle) this.commitChange();
    if (editing) this.scheduleSave();
    this.emit();
  }

  setTextFont(font: TextFont) {
    this.style = { ...this.style, textFont: font };
    const selected = this.selected().filter((element) => element.type === "text");
    if (!selected.length) {
      this.emit();
      return;
    }
    const editing = Boolean(this.editingTextId);
    if (!editing) this.beginChange();
    for (const element of selected) {
      if (element.type !== "text") continue;
      element.font = font;
      const measured = measureText(element.text || "写", element.fontSize, font, element);
      element.width = measured.width;
      element.height = measured.height;
    }
    if (!editing) this.commitChange();
    this.scheduleSave();
    this.emit();
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    if (width === this.width && height === this.height) return;
    const previousWidth = this.width;
    const previousHeight = this.height;
    this.width = width;
    this.height = height;
    if (this.presentation) return;
    if (this.framing) {
      if (this.flight) {
        const target = this.frameView();
        if (target) this.flight.to = target;
      } else {
        this.fitFrame();
      }
      if (!this.project) this.scheduleSave();
      this.emit();
      return;
    }
    if (previousWidth === 0 || previousHeight === 0) {
      if (!this.viewPinned) {
        this.view = { x: width / 2, y: height / 2, zoom: this.view.zoom || 1 };
      }
      this.emit();
      return;
    }
    const centerX = (previousWidth / 2 - this.view.x) / this.view.zoom;
    const centerY = (previousHeight / 2 - this.view.y) / this.view.zoom;
    this.view = {
      ...this.view,
      x: width / 2 - centerX * this.view.zoom,
      y: height / 2 - centerY * this.view.zoom,
    };
    if (!this.project) this.scheduleSave();
    this.emit();
  }

  pointerDown(screen: Point, mods: Mods, pointerId: number) {
    this.dismissWelcome();
    this.framing = false;
    this.cancelFlight();
    this.nudgeOpen = false;
    this.pointers.set(pointerId, screen);
    this.pointer = screen;
    if (this.swallow) return;
    if (this.pointers.size >= 2) {
      this.rollbackGesture();
      this.beginPinch();
      return;
    }
    if (this.editingTextId) return;
    const world = screenToWorld(screen, this.view);
    if (mods.button === 2) return;
    if (mods.button === 1 || this.space || this.tool === "hand") {
      this.gesture = { type: "pan", lastX: screen.x, lastY: screen.y };
      this.panning = true;
      this.emit();
      return;
    }
    if (mods.button !== 0) return;

    if (this.tool === "select") {
      if (this.inspected) {
        this.inspected = null;
        this.emitSoon();
      }
      this.beginSelect(screen, world, mods);
      return;
    }
    if (this.tool === "eraser") {
      this.beginChange();
      this.gesture = { type: "erase", sweep: new EraserSweep(world) };
      this.eraserTrail = [];
      this.eraseAt(world, mods.alt);
      return;
    }
    if (this.tool === "laser") {
      this.laser = [{ x: screen.x, y: screen.y, at: Date.now() }];
      this.gesture = { type: "laser" };
      return;
    }
    if (this.tool === "lasso") {
      this.lasso = [world];
      this.selection.clear();
      this.gesture = { type: "lasso" };
      this.emit();
      return;
    }
    if (this.tool === "bucket") {
      this.pour(world);
      return;
    }
    if (this.tool === "text") {
      const hit = this.hitElement(world);
      if (hit?.type === "text") this.beginEdit(hit.id);
      else {
        this.notePage(world);
        this.beginEditNew(world);
      }
      return;
    }
    if (this.tool === "draw") {
      this.notePage(world);
      this.selection.clear();
      const point = { ...world, pressure: mods.pressure };
      this.preview = {
        ...this.styled(),
        type: "draw",
        continuous: true,
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
        points: [point],
      };
      this.gesture = { type: "draw" };
      this.emit();
      return;
    }
    this.notePage(world);
    this.selection.clear();
    const shape = this.tool === "frame" ? "rect" : this.tool;
    if (shape === "line" || shape === "arrow") {
      this.preview = {
        ...this.styled(),
        type: shape,
        strokeStyle: this.style.strokeStyle,
        fillStyle: "none",
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
        points: [
          { x: world.x, y: world.y },
          { x: world.x, y: world.y },
        ],
      };
    } else if (shape === "rect" || shape === "ellipse" || shape === "diamond") {
      this.preview = {
        ...this.styled(),
        type: shape,
        strokeStyle: this.style.strokeStyle,
        cornerRadius: shape === "ellipse" ? 0 : this.style.cornerRadius,
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
      };
    }
    this.gesture = { type: "create", originWorld: world, frame: this.tool === "frame" };
    this.emit();
  }

  pointerMove(samples: Point[], mods: Mods, pointerId: number) {
    const screen = samples[samples.length - 1];
    if (!screen) return;
    if (this.pointers.has(pointerId)) this.pointers.set(pointerId, screen);
    else if (this.pointers.size || !this.gestureIdle()) return;
    this.pointer = screen;
    if (this.swallow) return;
    if (this.gesture.type === "pinch" || this.pointers.size >= 2) {
      this.updatePinch();
      return;
    }
    const world = screenToWorld(screen, this.view);
    if (this.gesture.type === "none") {
      this.updateHover(screen, world);
      return;
    }
    if (this.gesture.type === "pan") {
      this.view = {
        ...this.view,
        x: this.view.x + screen.x - this.gesture.lastX,
        y: this.view.y + screen.y - this.gesture.lastY,
      };
      this.gesture.lastX = screen.x;
      this.gesture.lastY = screen.y;
      this.viewPinned = true;
      return;
    }
    if (this.gesture.type === "marquee") {
      this.marquee = normalizeBox(this.gesture.origin, world);
      const next = new Set(this.gesture.base);
      for (const element of this.elements) {
        if (containsBox(this.marquee, elementBounds(element))) next.add(element.id);
      }
      this.selection = next;
      return;
    }
    if (this.gesture.type === "move") {
      if (Math.hypot(screen.x - this.gesture.originScreen.x, screen.y - this.gesture.originScreen.y) > 3) {
        this.gesture.moved = true;
      }
      let dx = world.x - this.gesture.originWorld.x;
      let dy = world.y - this.gesture.originWorld.y;
      if (mods.shift) {
        if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
        else dx = 0;
      }
      for (const [id, start] of this.gesture.starts) {
        const element = this.elements.find((item) => item.id === id);
        if (!element) continue;
        const moved = cloneElement(start);
        translateElement(moved, dx, dy);
        Object.assign(element, moved);
      }
      return;
    }
    if (this.gesture.type === "resize") {
      this.applyResize(this.gesture, world, mods.shift);
      return;
    }
    if (this.gesture.type === "scale") {
      this.applyScale(this.gesture, world, mods.shift);
      return;
    }
    if (this.gesture.type === "endpoint") {
      const gesture = this.gesture;
      const element = this.elements.find((item) => item.id === gesture.id);
      if (!element || (element.type !== "line" && element.type !== "arrow")) return;
      const start = gesture.start;
      if (start.type !== "line" && start.type !== "arrow") return;
      const points = start.points.map((point) => ({ ...point }));
      const anchor = points[gesture.index === 0 ? 1 : Math.max(0, gesture.index - 1)];
      const target = mods.shift && anchor ? constrainAngle(anchor, world) : world;
      if (!points[gesture.index]) return;
      points[gesture.index] = { x: target.x, y: target.y };
      element.points = points;
      const bounds = elementBounds(element);
      element.x = bounds.x;
      element.y = bounds.y;
      element.width = bounds.width;
      element.height = bounds.height;
      return;
    }
    if (this.gesture.type === "create" && this.preview) {
      this.updatePreview(world, mods.shift, mods.alt);
      return;
    }
    if (this.gesture.type === "draw" && this.preview?.type === "draw") {
      for (const sample of samples) {
        const point = {
          ...screenToWorld(sample, this.view),
          pressure: sample.pressure,
        };
        const points = this.preview.points;
        const last = points[points.length - 1];
        if (last && Math.hypot(point.x - last.x, point.y - last.y) < 0.45 / this.view.zoom) continue;
        points.push(point);
      }
      return;
    }
    if (this.gesture.type === "erase") {
      for (const sample of samples) this.eraseAt(screenToWorld(sample, this.view), mods.alt);
      return;
    }
    if (this.gesture.type === "laser") {
      const now = Date.now();
      for (const sample of samples) {
        const last = this.laser[this.laser.length - 1];
        if (last && Math.hypot(last.x - sample.x, last.y - sample.y) < 0.4) continue;
        this.laser.push({ x: sample.x, y: sample.y, at: now });
      }
      this.pruneLaser();
      return;
    }
    if (this.gesture.type === "lasso" && this.lasso) {
      const last = this.lasso[this.lasso.length - 1];
      if (!last || Math.hypot(world.x - last.x, world.y - last.y) > 1.4 / this.view.zoom) {
        this.lasso.push(world);
      }
    }
  }

  pointerUp(screen: Point, pointerId: number, mods: Mods) {
    // A short, fast drag may not deliver a move event before release.
    if (this.pointers.has(pointerId) && this.pointers.size === 1 &&
        (this.gesture.type === "create" || this.gesture.type === "draw" || this.gesture.type === "move" || this.gesture.type === "laser")) {
      this.pointerMove([screen], mods, pointerId);
    }
    if (this.gesture.type === "erase" && this.pointers.has(pointerId)) {
      const end = screenToWorld(screen, this.view);
      const last = this.gesture.sweep.last;
      // Do not re-mark a restored element if Option was released before pointerup.
      if (end.x !== last.x || end.y !== last.y) this.eraseAt(end, mods.alt);
    }
    if (!this.pointers.delete(pointerId)) return;
    this.pointer = this.pointers.size ? screen : null;
    if (this.gesture.type === "pinch") {
      if (this.pointers.size < 2) {
        this.gesture = { type: "none" };
        this.pinch = null;
        this.swallow = this.pointers.size > 0;
        if (this.project) this.emit();
        else this.scheduleSave();
      }
      return;
    }
    if (this.swallow) {
      if (this.pointers.size === 0) this.swallow = false;
      return;
    }
    const gesture = this.gesture;
    this.gesture = { type: "none" };
    this.panning = false;
    if (gesture.type === "pan") {
      if (!this.project) this.scheduleSave();
      this.emit();
      return;
    }
    if (gesture.type === "marquee") {
      this.marquee = null;
      this.inspected = this.selection.size ? this.selection : null;
      this.syncStyleFromSelection();
      this.emit();
      return;
    }
    if (gesture.type === "move") {
      if (!gesture.moved) {
        this.cancelChange();
        if (gesture.originals) this.selection = gesture.originals;
        if (gesture.toggleOffId) {
          this.selection.delete(gesture.toggleOffId);
          if (!this.selection.size) this.selection = new Set();
          this.syncStyleFromSelection();
        }
        this.inspected = this.selection.size ? this.selection : null;
      } else {
        this.commitChange();
      }
      this.emit();
      return;
    }
    if (gesture.type === "resize" || gesture.type === "endpoint" || gesture.type === "scale") {
      this.commitChange();
      this.emit();
      return;
    }
    if (gesture.type === "erase") {
      if (this.eraseMarks.size) {
        this.elements = this.elements.filter((item) => !this.eraseMarks.has(item.id));
        this.eraseMarks.clear();
      }
      this.commitChange();
      this.releaseTool();
      this.emit();
      return;
    }
    if (gesture.type === "laser") {
      this.emit();
      return;
    }
    if (gesture.type === "lasso") {
      this.finishLasso();
      return;
    }
    if (gesture.type === "create") this.finishCreate(gesture.frame);
    if (gesture.type === "draw") this.finishDraw();
  }

  doubleClick(world: Point) {
    if (this.tool !== "select" || this.space || !this.gestureIdle() || this.editingTextId) return;
    this.cancelChange();
    this.gesture = { type: "none" };
    const hit = this.hitElement(world);
    if (hit?.type === "text") {
      this.beginEdit(hit.id);
      return;
    }
    if (hit) return;
    this.beginEditNew(world);
  }

  contextAt(world: Point) {
    const hit = this.hitElement(world);
    if (hit && !this.selection.has(hit.id)) {
      this.selection = new Set([hit.id]);
      this.syncStyleFromSelection();
    }
    this.emit();
  }

  keyDown(key: string, mods: { meta: boolean; shift: boolean; ctrl: boolean; alt?: boolean }) {
    if (this.editingTextId) return;
    if (key === "Escape") {
      this.cancelGesture();
      this.playingId = null;
      this.selection.clear();
      this.setTool("select");
      return;
    }
    if (!this.gestureIdle()) return;
    const command = mods.meta || mods.ctrl;
    const nudging = key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown";
    if (!nudging) this.nudgeOpen = false;
    if (key === " " && !command && !mods.alt) {
      this.space = true;
      this.emit();
      return;
    }
    if (command && key.toLowerCase() === "z") {
      if (mods.shift) this.redo();
      else this.undo();
      return;
    }
    if (command && key.toLowerCase() === "y") {
      this.redo();
      return;
    }
    if (command && key.toLowerCase() === "d") {
      this.duplicate();
      return;
    }
    if (command && key.toLowerCase() === "a") {
      this.selectAll();
      return;
    }
    if (command && (key === "c" || key === "x")) {
      void this.copy(key === "x");
      return;
    }
    if (command && (key === "=" || key === "+")) {
      this.zoomBy(1.1);
      return;
    }
    if (command && key === "-") {
      this.zoomBy(1 / 1.1);
      return;
    }
    if (command && key === "0") {
      this.zoomBy(1 / this.view.zoom);
      return;
    }
    if (!command && mods.shift && (key === "1" || key === "2")) {
      if (key === "1") this.resetView();
      else if (this.selection.size) this.focusOnElements(this.selected());
      else this.showToast("请先选择要放大的内容");
      return;
    }
    if (command && key === "[") {
      this.bring(mods.shift ? "back" : "backward");
      return;
    }
    if (command && key === "]") {
      this.bring(mods.shift ? "front" : "forward");
      return;
    }
    if (!command && key === "[") {
      this.applyStyle({ strokeWidth: clamp(this.style.strokeWidth - 0.5, 0.8, 16) });
      return;
    }
    if (!command && key === "]") {
      this.applyStyle({ strokeWidth: clamp(this.style.strokeWidth + 0.5, 0.8, 16) });
      return;
    }
    if (key === "Delete" || key === "Backspace") {
      this.deleteSelection();
      return;
    }
    if (!command && mods.shift && key.toLowerCase() === "x") {
      this.convertStroke();
      return;
    }
    if (!command && key === "Enter" && this.selection.size === 1) {
      const only = this.selected()[0];
      if (only?.type === "text") this.beginEdit(only.id);
      return;
    }
    if (!command && (key === "q" || key === "Q")) {
      this.toggleLock();
      return;
    }
    if (!command && mods.alt && (key === "ArrowLeft" || key === "ArrowRight")) {
      this.stepPage(key === "ArrowLeft" ? -1 : 1);
      return;
    }
    const nudgeX = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
    const nudgeY = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
    if (!command && (nudgeX || nudgeY) && this.selection.size) {
      const step = mods.shift ? 10 : 1;
      this.nudge(nudgeX * step, nudgeY * step);
      return;
    }
    if (command) return;
    const tool = TOOL_KEYS.get(key);
    if (tool) this.setTool(tool);
  }

  keyUp(key: string) {
    if (key.startsWith("Arrow")) this.nudgeOpen = false;
    if (key === " ") {
      this.space = false;
      this.emit();
    }
  }

  deleteSelection() {
    this.dismissWelcome();
    if (!this.selection.size) return;
    this.beginChange();
    this.elements = this.elements.filter((element) => !this.selection.has(element.id));
    this.selection.clear();
    this.commitChange();
    this.emit();
  }

  clearSelection() {
    this.dismissWelcome();
    if (this.selection.size) {
      this.selection.clear();
      this.emit();
      return;
    }
    if (this.tool !== "select") this.setTool("select");
  }

  selectAll() {
    this.tool = "select";
    this.selection = new Set(this.elements.map((element) => element.id));
    this.inspected = this.selection;
    this.syncStyleFromSelection();
    this.emit();
  }

  duplicate() {
    const selected = this.selected();
    if (!selected.length) return;
    this.beginChange();
    const copies = selected.map((element) => {
      const copy = cloneElement(element);
      translateElement(copy, 28, 28);
      copy.id = uid();
      copy.seed = Math.floor(Math.random() * 1_000_000_000);
      return copy;
    });
    this.elements = [...this.elements, ...copies];
    this.selection = new Set(copies.map((element) => element.id));
    this.commitChange();
    this.emit();
  }

  bring(direction: "forward" | "backward" | "front" | "back") {
    if (!this.selection.size) return;
    this.beginChange();
    if (direction === "front" || direction === "back") {
      const picked = this.elements.filter((element) => this.selection.has(element.id));
      const rest = this.elements.filter((element) => !this.selection.has(element.id));
      this.elements = direction === "front" ? [...rest, ...picked] : [...picked, ...rest];
    } else if (direction === "forward") {
      for (let index = this.elements.length - 2; index >= 0; index -= 1) {
        if (
          this.selection.has(this.elements[index].id) &&
          !this.selection.has(this.elements[index + 1].id)
        ) {
          const next = this.elements[index + 1];
          this.elements[index + 1] = this.elements[index];
          this.elements[index] = next;
        }
      }
    } else {
      for (let index = 1; index < this.elements.length; index += 1) {
        if (
          this.selection.has(this.elements[index].id) &&
          !this.selection.has(this.elements[index - 1].id)
        ) {
          const previous = this.elements[index - 1];
          this.elements[index - 1] = this.elements[index];
          this.elements[index] = previous;
        }
      }
    }
    this.commitChange();
    this.emit();
  }

  reseed() {
    const targets = this.selected().filter(
      (element) => element.type !== "text" && element.type !== "draw",
    );
    if (!targets.length) {
      this.showToast("文字和随手画没有手抖种子");
      return;
    }
    this.beginChange();
    for (const element of targets) element.seed = Math.floor(Math.random() * 1_000_000_000);
    this.commitChange();
    this.emit();
  }

  undo() {
    if (this.editingTextId) return;
    const previous = this.past.pop();
    if (!previous) return;
    this.future.push(this.captureSnap());
    this.restoreSnap(previous);
    this.selection.clear();
    this.preview = null;
    this.syncHistory();
    this.scheduleSave();
    this.emit();
  }

  redo() {
    if (this.editingTextId) return;
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.captureSnap());
    this.restoreSnap(next);
    this.selection.clear();
    this.syncHistory();
    this.scheduleSave();
    this.emit();
  }

  zoomBy(factor: number) {
    this.zoomAt({ x: this.width / 2, y: this.height / 2 }, factor);
  }

  zoomAt(anchor: Point, factor: number) {
    this.framing = false;
    this.cancelFlight();
    const next = clamp(this.view.zoom * factor, 0.05, 5);
    const world = screenToWorld(anchor, this.view);
    this.view = {
      zoom: next,
      x: anchor.x - world.x * next,
      y: anchor.y - world.y * next,
    };
    this.viewPinned = true;
    if (!this.project) this.scheduleSave();
    this.emitSoon();
  }

  wheel(screen: Point, deltaX: number, deltaY: number, zooming: boolean) {
    this.framing = false;
    this.cancelFlight();
    if (zooming) {
      const next = clamp(this.view.zoom * Math.exp(-deltaY * 0.0016), 0.05, 5);
      const world = screenToWorld(screen, this.view);
      this.view = {
        zoom: next,
        x: screen.x - world.x * next,
        y: screen.y - world.y * next,
      };
    } else {
      this.view = {
        ...this.view,
        x: this.view.x - deltaX,
        y: this.view.y - deltaY,
      };
    }
    this.viewPinned = true;
    if (!this.project) this.scheduleSave();
    this.emitSoon();
  }

  resetView() {
    if (this.pages.length) {
      this.framing = true;
      this.frameTarget = this.pages.length > 1 ? "board" : "page";
      this.fitFrame();
      this.scheduleSave();
      this.emit();
      return;
    }
    if (this.elements.length) this.focusOnElements();
    else {
      this.view = { x: this.width / 2, y: this.height / 2, zoom: 1 };
      this.viewPinned = true;
      this.scheduleSave();
      this.emit();
    }
  }

  dismissWelcome() {
    if (!this.showWelcome) return;
    this.showWelcome = false;
    this.emit();
  }

  get canLoadSample() {
    return this.loaded && !this.elements.length && !this.pages.length && !this.preview;
  }

  loadSample() {
    if (!this.canLoadSample) return;
    this.beginChange();
    this.tool = "select";
    const elements = sampleElements();
    for (const element of elements) {
      if (element.type === "text") {
        const measured = measureText(element.text, element.fontSize, element.font, element);
        element.width = measured.width;
        element.height = measured.height;
      }
    }
    this.elements = elements;
    this.selection.clear();
    if (this.paper === "night") this.paper = "plain";
    this.commitChange();
    this.focusOnElements();
    this.showToast("点选文字、图形或笔迹，再点「删除」");
  }

  clearPage() {
    this.dismissWelcome();
    if (!this.elements.length) return;
    this.beginChange();
    this.elements = [];
    this.selection.clear();
    this.commitChange();
    this.emit();
  }

  newSketch() {
    if (this.file.sketches.length >= MAX_SKETCHES) {
      this.showToast("册页满了，先删掉一页或导出");
      return;
    }
    this.captureActive();
    const sketch = blankSketch();
    sketch.view = { x: this.width / 2, y: this.height / 2, zoom: 1 };
    this.file.sketches.unshift(sketch);
    this.file.activeId = sketch.id;
    this.applySketch(sketch);
    this.past = [];
    this.future = [];
    this.syncHistory();
    this.persist();
    this.emit();
  }

  openSketch(id: string) {
    if (id === this.activeId) return;
    const next = this.file.sketches.find((sketch) => sketch.id === id);
    if (!next) return;
    this.captureActive();
    this.file.activeId = id;
    this.applySketch(next);
    this.past = [];
    this.future = [];
    this.syncHistory();
    this.persist();
    this.emit();
  }

  deleteSketch(id: string) {
    if (this.file.sketches.length === 1) {
      this.clearPage();
      this.showToast("这是最后一页，已经擦干净了");
      return;
    }
    this.captureActive();
    this.file.sketches = this.file.sketches.filter((sketch) => sketch.id !== id);
    if (this.file.activeId === id) {
      const next = this.file.sketches[0];
      this.file.activeId = next.id;
      this.applySketch(next);
      this.past = [];
      this.future = [];
      this.syncHistory();
    }
    this.persist();
    this.emit();
  }

  // Include text still in the textarea when Orca saves or unloads the tab.
  // The original remains in textSnapshot for Escape and one-step undo.
  previewProjectText(value: string) {
    if (!this.project || !this.editingTextId) return;
    const element = this.elements.find((item) => item.id === this.editingTextId);
    if (element?.type !== "text") return;
    element.text = value;
    const size = measureText(value, element.fontSize, element.font, element);
    element.width = size.width;
    element.height = size.height;
    this.scheduleSave();
  }

  commitText(value: string) {
    const id = this.editingTextId;
    if (!id) return;
    const element = this.elements.find((item) => item.id === id);
    this.editingTextId = null;
    if (!element || element.type !== "text") {
      this.textSnapshot = null;
      this.emit();
      return;
    }
    const text = value.replace(/[ \t]+$/g, "");
    const before = this.textSnapshot?.elements.find((item) => item.id === id);
    let changed: boolean;
    if (!text.trim()) {
      this.elements = this.elements.filter((item) => item.id !== id);
      this.selection.delete(id);
      // Emptying existing text is undoable. Abandoning a new text box is not an edit.
      changed = Boolean(before);
    } else {
      element.text = text;
      const measured = measureText(text, element.fontSize, element.font, element);
      element.width = measured.width;
      element.height = measured.height;
      changed =
        before?.type !== "text" ||
        before.text !== text ||
        before.fontSize !== element.fontSize ||
        before.font !== element.font ||
        before.stroke !== element.stroke ||
        before.opacity !== element.opacity ||
        before.textAlign !== element.textAlign ||
        before.lineHeight !== element.lineHeight ||
        before.letterSpacing !== element.letterSpacing;
    }
    if (this.textSnapshot && changed) {
      this.past.push(this.textSnapshot);
      if (this.past.length > 80) this.past.shift();
      this.future = [];
      this.syncHistory();
    }
    this.textSnapshot = null;
    this.releaseTool();
    this.scheduleSave();
    this.emit();
  }

  cancelText() {
    if (this.textSnapshot) this.elements = this.textSnapshot.elements;
    if (this.editingTextId && !this.elements.some((item) => item.id === this.editingTextId)) {
      this.selection.delete(this.editingTextId);
    }
    this.textSnapshot = null;
    this.editingTextId = null;
    this.releaseTool();
    if (this.project) this.scheduleSave();
    this.emit();
  }

  remeasureText() {
    let changed = false;
    for (const element of this.elements) {
      if (element.type !== "text") continue;
      const measured = measureText(element.text, element.fontSize, element.font, element);
      if (measured.width !== element.width || measured.height !== element.height) {
        element.width = measured.width;
        element.height = measured.height;
        changed = true;
      }
    }
    if (changed && !this.project) this.scheduleSave();
  }

  toDocument() {
    return {
      app: "zhijian",
      version: 1,
      name: this.sketchName.trim() || "未命名草稿",
      paper: this.paper,
      sheet: this.sheet,
      frame: this.frame,
      pages: this.pages.map((page) => ({ ...page })),
      columns: this.columns,
      activePageId: this.activePageId,
      note: this.sheetNote,
      paletteId: this.paletteId,
      elements: cloneElements(this.elements),
    };
  }

  importDocument(raw: string) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      this.showToast("这份 JSON 读不出来");
      return false;
    }
    if (!parsed || typeof parsed !== "object") {
      this.showToast("这份 JSON 不是纸间的草稿");
      return false;
    }
    const record = parsed as Record<string, unknown>;
    const elements = sanitizeElements(record.elements, !!this.project);
    if (!elements) {
      this.showToast("这份 JSON 不是纸间的草稿");
      return false;
    }
    this.beginChange();
    this.elements = elements;
    if (typeof record.name === "string" && record.name.trim()) {
      this.sketchName = record.name.trim().slice(0, 40);
    }
    if (isPaper(record.paper)) this.paper = record.paper;
    this.sheet = normalizeSheet(record.sheet, paperColor(this.paper));
    const frame = isFrame(record.frame) ? record.frame : "free";
    this.pages = normalizePages(record.pages, frame);
    this.sheetNote = cleanNote(record.note);
    this.columns = normalizeColumns(record.columns);
    this.activePageId = normalizeActivePage(record.activePageId, this.pages);
    this.syncFrameFromActive();
    this.paletteId = paletteById(typeof record.paletteId === "string" ? record.paletteId : null)?.id ?? null;
    this.selection.clear();
    this.remeasureText();
    this.commitChange();
    this.focusOnElements();
    this.showToast("草稿已经铺到这页上");
    return true;
  }

  /** Open a draft from a file as its own page in 册页, so nothing gets overwritten. */
  openDraft(raw: string) {
    if (this.elements.length > 0 || this.pages.length > 0) {
      const before = this.file.sketches.length;
      this.newSketch();
      if (this.file.sketches.length === before) return false;
    }
    return this.importDocument(raw);
  }

  async copy(cut = false) {
    const selected = this.selected();
    if (!selected.length) return;
    const snapshot = JSON.stringify({ app: "zhijian-clip", elements: selected });
    const sketch = this.activeId;
    try {
      await navigator.clipboard.writeText(snapshot);
      if (cut) {
        // Do not delete a changed selection after an asynchronous permission prompt.
        if (sketch !== this.activeId || this.editingTextId || !this.gestureIdle() ||
            snapshot !== JSON.stringify({ app: "zhijian-clip", elements: this.selected() })) {
          this.showToast("选区已变动，只复制了原内容");
          return;
        }
        this.deleteSelection();
        this.showToast("已剪切，可撤销");
        return;
      }
      this.showToast(selected.length > 1 ? `抄下了 ${selected.length} 笔` : "抄下了这一笔");
    } catch {
      this.showToast("浏览器没有放开剪贴板");
    }
  }

  async paste() {
    try {
      const text = await navigator.clipboard.readText();
      if (this.pasteClip(text)) return;
      if (text.trim()) this.pasteText(text);
    } catch {
      this.showToast("用 ⌘/Ctrl V 粘贴");
    }
  }

  /** Plain text from the clipboard becomes a text element in the middle of the view. */
  pasteText(text: string) {
    const clean = text.replace(/\r\n?/g, "\n").trim().slice(0, 4000);
    if (!clean) return;
    const fontSize = 32;
    const spacing = { letterSpacing: this.style.letterSpacing, lineHeight: this.style.lineHeight };
    const measured = measureText(clean, fontSize, this.style.textFont, spacing);
    this.placeMedia({
      ...this.styled(),
      type: "text",
      x: 0,
      y: 0,
      text: clean,
      fontSize,
      font: this.style.textFont,
      ...(spacing.letterSpacing ? { letterSpacing: spacing.letterSpacing } : {}),
      ...(spacing.lineHeight ? { lineHeight: spacing.lineHeight } : {}),
      width: measured.width,
      height: measured.height,
      fillStyle: "none",
    });
  }

  /** Shapes copied inside 纸间. Returns false when the text is something else. */
  pasteClip(text: string) {
    try {
      const parsed = JSON.parse(text) as { app?: string; elements?: unknown };
      if (parsed.app !== "zhijian-clip") return false;
      const elements = sanitizeElements(parsed.elements);
      if (!elements?.length) return true;
      this.beginChange();
      const copies = elements.map((element) => {
        const copy = cloneElement(element);
        translateElement(copy, 28, 28);
        copy.id = uid();
        copy.seed = Math.floor(Math.random() * 1_000_000_000);
        return copy;
      });
      this.elements = [...this.elements, ...copies];
      this.selection = new Set(copies.map((element) => element.id));
      this.tool = "select";
      this.commitChange();
      this.emit();
      return true;
    } catch {
      return false;
    }
  }

  desiredCursor() {
    if (this.editingTextId) return "text";
    if (this.panning || this.gesture.type === "pan") return "grabbing";
    if (this.space || this.tool === "hand") return "grab";
    if (this.gesture.type === "move") return "move";
    if (this.tool === "text") return "text";
    if (this.tool === "draw" || this.tool === "eraser") return "none";
    if (this.tool !== "select") return "crosshair";
    if (this.hoverHandle === "nw" || this.hoverHandle === "se") return "nwse-resize";
    if (this.hoverHandle === "ne" || this.hoverHandle === "sw") return "nesw-resize";
    if (this.hoverHandle === "n" || this.hoverHandle === "s") return "ns-resize";
    if (this.hoverHandle === "e" || this.hoverHandle === "w") return "ew-resize";
    if (this.hoverHandle?.startsWith("p") || this.hoverHandle?.startsWith("m")) return "move";
    if (this.hoverId) return "move";
    return "default";
  }

  private beginSelect(screen: Point, world: Point, mods: Mods) {
    if (this.selection.size > 1) {
      const bounds = elementsBounds(this.selected());
      const handle = bounds ? this.hitBoxHandle(screen, bounds) : null;
      if (handle && bounds) {
        this.beginChange();
        const starts = new Map<string, SceneElement>();
        for (const element of this.selected()) starts.set(element.id, cloneElement(element));
        this.gesture = { type: "scale", handle, from: bounds, starts };
        return;
      }
    }
    if (this.selection.size === 1) {
      const only = this.selected()[0];
      const handle = only ? this.hitHandle(screen, only) : null;
      if (handle && only) {
        this.beginChange();
        if (handle.startsWith("m") && (only.type === "line" || only.type === "arrow")) {
          const segment = Number(handle.slice(1));
          if (!Number.isInteger(segment) || only.points.length >= MAX_LINE_NODES) {
            this.cancelChange();
            if (only.points.length >= MAX_LINE_NODES) this.showToast("这条线上的节点已经够多了");
            return;
          }
          const mid = segmentMidpoint(only.points, segment);
          const points = only.points.map((point) => ({ ...point }));
          points.splice(segment + 1, 0, { x: mid.x, y: mid.y });
          only.points = points;
          this.fitLinear(only);
          this.gesture = { type: "endpoint", id: only.id, index: segment + 1, start: cloneElement(only) };
          this.emit();
          return;
        }
        if (handle.startsWith("p") && (only.type === "line" || only.type === "arrow")) {
          const index = Number(handle.slice(1));
          if (!Number.isInteger(index) || !only.points[index]) {
            this.cancelChange();
            return;
          }
          if (mods.alt && index > 0 && index < only.points.length - 1) {
            only.points = only.points.filter((_, pointIndex) => pointIndex !== index);
            this.fitLinear(only);
            this.commitChange();
            this.emit();
            return;
          }
          this.gesture = { type: "endpoint", id: only.id, index, start: cloneElement(only) };
        } else {
          this.gesture = { type: "resize", id: only.id, handle: handle as Handle, start: cloneElement(only) };
        }
        return;
      }
    }
    const hit = this.hitElement(world);
    if (hit) {
      let toggleOffId: string | null = null;
      if (mods.shift) {
        if (this.selection.has(hit.id)) toggleOffId = hit.id;
        else this.selection.add(hit.id);
      } else if (!this.selection.has(hit.id)) {
        this.selection = new Set([hit.id]);
      }
      this.syncStyleFromSelection();
      this.beginChange();
      const originals = mods.alt ? new Set(this.selection) : undefined;
      if (mods.alt) {
        const copies = this.selected().map((element) => {
          const copy = cloneElement(element);
          copy.id = uid();
          copy.seed = Math.floor(Math.random() * 1_000_000_000);
          return copy;
        });
        this.elements = [...this.elements, ...copies];
        this.selection = new Set(copies.map((element) => element.id));
      }
      const starts = new Map<string, SceneElement>();
      for (const element of this.selected()) starts.set(element.id, cloneElement(element));
      this.gesture = {
        type: "move",
        originScreen: screen,
        originWorld: world,
        starts,
        moved: false,
        toggleOffId,
        originals,
      };
      this.emit();
      return;
    }
    this.notePage(world);
    this.gesture = {
      type: "marquee",
      origin: world,
      base: mods.shift ? new Set(this.selection) : new Set(),
    };
    if (!mods.shift) this.selection = new Set();
    this.marquee = { x: world.x, y: world.y, width: 0, height: 0 };
    this.emit();
  }

  updateModifiers(shift: boolean, alt: boolean) {
    if (this.gesture.type === "create" && this.pointer) {
      this.updatePreview(screenToWorld(this.pointer, this.view), shift, alt);
    }
  }

  private updatePreview(world: Point, shift: boolean, fromCenter: boolean) {
    const preview = this.preview;
    const gesture = this.gesture;
    if (!preview || gesture.type !== "create") return;
    if (preview.type === "line" || preview.type === "arrow") {
      const origin = preview.points[0];
      const end = shift ? constrainAngle(origin, world) : world;
      preview.points = [origin, { x: end.x, y: end.y }];
      return;
    }
    let width = world.x - gesture.originWorld.x;
    let height = world.y - gesture.originWorld.y;
    if (shift) {
      const size = Math.max(Math.abs(width), Math.abs(height));
      width = Math.sign(width || 1) * size;
      height = Math.sign(height || 1) * size;
    }
    preview.x = gesture.originWorld.x - (fromCenter ? width : 0);
    preview.y = gesture.originWorld.y - (fromCenter ? height : 0);
    if (fromCenter) {
      width *= 2;
      height *= 2;
    }
    preview.width = width;
    preview.height = height;
  }

  private finishCreate(frame = false) {
    const preview = this.preview;
    this.preview = null;
    if (!preview) return;
    if (preview.type === "line" || preview.type === "arrow") {
      const start = preview.points[0];
      const end = preview.points[1];
      if (!start || !end || Math.hypot(end.x - start.x, end.y - start.y) < 4) {
        this.emit();
        return;
      }
      const bounds = elementBounds(preview);
      preview.x = bounds.x;
      preview.y = bounds.y;
      preview.width = bounds.width;
      preview.height = bounds.height;
    } else {
      if (Math.abs(preview.width) < 4 || Math.abs(preview.height) < 4) {
        this.emit();
        return;
      }
      if (preview.width < 0) {
        preview.x += preview.width;
        preview.width = -preview.width;
      }
      if (preview.height < 0) {
        preview.y += preview.height;
        preview.height = -preview.height;
      }
    }
    this.beginChange();
    const made = [preview];
    if (frame && preview.type === "rect") {
      const fontSize = 26;
      const text = "画框";
      const measured = measureText(text, fontSize, "hand");
      made.push({
        ...this.styled(),
        type: "text",
        x: preview.x + 14,
        y: preview.y + 12,
        width: measured.width,
        height: measured.height,
        text,
        fontSize,
        font: "hand",
      });
    }
    this.elements = [...this.elements, ...made];
    this.selection = new Set(made.map((element) => element.id));
    this.syncStyleFromSelection();
    this.commitChange();
    this.releaseTool();
    this.emit();
  }

  private finishDraw() {
    const preview = this.preview;
    this.preview = null;
    if (!preview || preview.type !== "draw") return;
    // Keep exactly the samples the user saw, even for a single tap.
    if (!preview.points.length) return;
    const bounds = elementBounds(preview);
    preview.x = bounds.x;
    preview.y = bounds.y;
    preview.width = bounds.width;
    preview.height = bounds.height;
    this.beginChange();
    this.elements = [...this.elements, preview];
    this.selection.clear();
    this.commitChange();
    this.emit();
  }

  private applyResize(
    gesture: { id: string; handle: Handle; start: SceneElement },
    world: Point,
    shift: boolean,
  ) {
    const element = this.elements.find((item) => item.id === gesture.id);
    if (!element) return;
    const start = gesture.start;
    if (start.type === "text") {
      const from = elementBounds(start);
      const to = resizeBox(from, gesture.handle, world, null);
      const scale = to.height / Math.max(1, from.height);
      const fontSize = clamp(start.fontSize * scale, 14, 240);
      const measured = measureText(start.text || "写", fontSize, start.font, start);
      let x = from.x;
      let y = from.y;
      if (gesture.handle.includes("w")) x = from.x + from.width - measured.width;
      if (gesture.handle.includes("n")) y = from.y + from.height - measured.height;
      Object.assign(element, {
        ...start,
        x,
        y,
        width: measured.width,
        height: measured.height,
        fontSize,
      });
      return;
    }
    if (start.type === "draw") {
      const from = elementBounds(start);
      const ratio = shift && from.height > 0 ? from.width / from.height : null;
      const to = resizeBox(from, gesture.handle, world, ratio);
      const points = start.points.map((point) => mapPoint(point, from, to));
      Object.assign(element, {
        ...start,
        points,
        x: to.x,
        y: to.y,
        width: to.width,
        height: to.height,
      });
      return;
    }
    if (
      start.type === "rect" ||
      start.type === "ellipse" ||
      start.type === "diamond" ||
      start.type === "image" ||
      start.type === "video"
    ) {
      const from = elementBounds(start);
      const to = resizeBox(from, gesture.handle, world, shift ? 1 : null);
      Object.assign(element, { ...start, ...to });
    }
  }

  private applyScale(
    gesture: { handle: Handle; from: Box; starts: Map<string, SceneElement> },
    world: Point,
    shift: boolean,
  ) {
    const ratio = shift && gesture.from.height > 0 ? gesture.from.width / gesture.from.height : null;
    const to = resizeBox(gesture.from, gesture.handle, world, ratio);
    for (const [id, start] of gesture.starts) {
      const element = this.elements.find((item) => item.id === id);
      if (!element) continue;
      Object.assign(element, scaleElement(start, gesture.from, to));
    }
  }

  private eraseAt(world: Point, restore: boolean) {
    if (this.gesture.type !== "erase") return;
    const now = performance.now();
    const radius = this.eraserSize / (2 * this.view.zoom);
    const sweep = this.gesture.sweep;
    if (this.eraserMode === "partial") {
      this.elements = sweep.partial(this.elements, world, radius);
    } else {
      sweep.mark(this.elements, world, radius, this.eraseMarks, restore, now);
    }
    this.eraserTrail.push({ x: world.x, y: world.y, at: now });
    while (this.eraserTrail.length > 128 || this.eraserTrail[0]?.at < now - 360) this.eraserTrail.shift();
  }

  private nudge(dx: number, dy: number) {
    if (!this.nudgeOpen) this.beginChange();
    for (const element of this.selected()) translateElement(element, dx, dy);
    if (!this.nudgeOpen) this.commitChange();
    this.nudgeOpen = true;
    this.scheduleSave();
    this.emit();
  }

  private releaseTool() {
    if (this.tool === "select" || this.tool === "hand") return;
    if (this.toolLocked || this.tool === "draw" || this.tool === "eraser") {
      if (this.tool !== "lasso") this.selection.clear();
      return;
    }
    this.tool = "select";
  }

  private beginEdit(id: string) {
    const element = this.elements.find((item) => item.id === id);
    if (!element || element.type !== "text") return;
    this.textSnapshot = this.captureSnap();
    this.editingTextId = id;
    this.selection = new Set([id]);
    this.syncStyleFromSelection();
    this.emit();
  }

  private beginEditNew(world: Point) {
    this.textSnapshot = this.captureSnap();
    const fontSize = this.style.fontSize ?? 32;
    const element: SceneElement = {
      ...this.styled(),
      type: "text",
      x: world.x,
      y: world.y - fontSize * lineHeightOf(this.style) / 2,
      width: 4,
      height: fontSize * lineHeightOf(this.style),
      textAlign: this.style.textAlign ?? "left",
      text: "",
      fontSize,
      font: this.style.textFont,
      ...(this.style.letterSpacing ? { letterSpacing: this.style.letterSpacing } : {}),
      ...(this.style.lineHeight ? { lineHeight: this.style.lineHeight } : {}),
    };
    this.elements = [...this.elements, element];
    this.selection = new Set([element.id]);
    this.editingTextId = element.id;
    this.emit();
  }

  private beginPinch() {
    const points = [...this.pointers.values()];
    if (points.length < 2) return;
    const mid = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
    this.pinch = {
      dist: Math.max(1, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)),
      zoom: this.view.zoom,
      world: screenToWorld(mid, this.view),
    };
    this.gesture = { type: "pinch" };
    this.panning = false;
  }

  private updatePinch() {
    if (!this.pinch) {
      this.beginPinch();
      return;
    }
    const points = [...this.pointers.values()];
    if (points.length < 2) return;
    const mid = {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
    const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    const zoom = clamp(this.pinch.zoom * (dist / this.pinch.dist), 0.05, 5);
    this.view = {
      zoom,
      x: mid.x - this.pinch.world.x * zoom,
      y: mid.y - this.pinch.world.y * zoom,
    };
    this.viewPinned = true;
    this.emitSoon();
  }

  private updateHover(screen: Point, world: Point) {
    if (this.tool !== "select") {
      this.hoverId = null;
      this.hoverHandle = null;
      return;
    }
    const group = this.selection.size > 1 ? elementsBounds(this.selected()) : null;
    const only = this.selection.size === 1 ? this.selected()[0] : null;
    const handle = group ? this.hitBoxHandle(screen, group) : only ? this.hitHandle(screen, only) : null;
    const hit = handle ? null : this.hitElement(world);
    this.hoverHandle = handle;
    this.hoverId = hit?.id ?? null;
  }

  private fitLinear(element: SceneElement) {
    if (element.type !== "line" && element.type !== "arrow") return;
    const bounds = elementBounds(element);
    element.x = bounds.x;
    element.y = bounds.y;
    element.width = bounds.width;
    element.height = bounds.height;
  }

  private hitHandle(screen: Point, element: SceneElement): string | null {
    if (element.type === "line" || element.type === "arrow") {
      const nodes = element.points.map((point) => worldToScreen(point, this.view));
      for (let index = 0; index < nodes.length; index += 1) {
        const node = nodes[index];
        if (Math.hypot(screen.x - node.x, screen.y - node.y) <= 10) return `p${index}`;
      }
      if (element.points.length < MAX_LINE_NODES) {
        for (let index = 0; index < element.points.length - 1; index += 1) {
          const mid = worldToScreen(segmentMidpoint(element.points, index), this.view);
          if (Math.hypot(screen.x - mid.x, screen.y - mid.y) <= 8) return `m${index}`;
        }
      }
      return null;
    }
    return this.hitBoxHandle(screen, elementBounds(element));
  }

  private hitBoxHandle(screen: Point, box: Box): Handle | null {
    const handles = handlePositions(box, this.view);
    for (const [handle, point] of Object.entries(handles)) {
      if (Math.hypot(screen.x - point.x, screen.y - point.y) <= 10) return handle as Handle;
    }
    return null;
  }

  private hitElement(world: Point, slop = 8 / this.view.zoom) {
    for (let index = this.elements.length - 1; index >= 0; index -= 1) {
      if (hitsElement(this.elements[index], world, slop)) return this.elements[index];
    }
    return null;
  }

  private selected() {
    return this.elements.filter((element) => this.selection.has(element.id));
  }

  private syncStyleFromSelection() {
    if (this.selection.size !== 1) return;
    const element = this.selected()[0];
    if (!element) return;
    this.style = {
      stroke: element.stroke,
      strokeStyle: element.strokeStyle ?? "solid",
      cornerRadius: element.cornerRadius ?? 0,
      fontSize: element.type === "text" ? element.fontSize : this.style.fontSize,
      textAlign: element.type === "text" ? element.textAlign ?? "left" : this.style.textAlign,
      letterSpacing: element.type === "text" ? element.letterSpacing : this.style.letterSpacing,
      lineHeight: element.type === "text" ? element.lineHeight : this.style.lineHeight,
      fill: element.fill,
      fillStyle: element.fillStyle,
      strokeWidth: element.strokeWidth,
      roughness: element.roughness,
      opacity: element.opacity,
      instrument: element.instrument,
      textFont: element.type === "text" ? element.font : this.style.textFont,
      fillGap: element.fillGap ?? this.style.fillGap,
    };
  }

  private styled() {
    return {
      id: uid(),
      stroke: this.style.stroke,
      fill: this.style.fill,
      fillStyle: this.style.fillStyle,
      strokeWidth: this.style.strokeWidth,
      roughness: this.style.roughness,
      opacity: this.style.opacity,
      seed: Math.floor(Math.random() * 1_000_000_000),
      instrument: this.style.instrument,
      fillGap: this.style.fillGap,
    };
  }

  private focusOnElements(elements = this.elements) {
    this.cancelFlight();
    this.framing = false;
    const bounds = elementsBounds(elements);
    if (!bounds || this.width === 0 || this.height === 0) {
      this.emit();
      return;
    }
    const { left, right, top, bottom } = this.stage;
    const w = Math.max(80, this.width - left - right);
    const h = Math.max(80, this.height - top - bottom);
    const zoom = clamp(Math.min((w - 48) / Math.max(bounds.width, 1),
      (h - 48) / Math.max(bounds.height, 1)), 0.05, elements === this.elements ? 1.2 : 5);
    this.view = {
      zoom,
      x: left + w / 2 - (bounds.x + bounds.width / 2) * zoom,
      y: top + h / 2 - (bounds.y + bounds.height / 2) * zoom,
    };
    this.viewPinned = true;
    if (!this.project) this.scheduleSave();
    this.emit();
  }

  private captureSnap(): HistorySnap {
    return {
      elements: cloneElements(this.elements),
      pages: this.pages.map((page) => ({ ...page })),
      columns: this.columns,
      activePageId: this.activePageId,
      sheetNote: this.sheetNote,
    };
  }

  private restoreSnap(snap: HistorySnap) {
    this.elements = snap.elements;
    this.pages = snap.pages.map((page) => ({ ...page, note: page.note ?? "", effect: page.effect ?? "glide" }));
    this.columns = snap.columns;
    this.activePageId = snap.activePageId;
    this.sheetNote = snap.sheetNote ?? "";
    this.syncFrameFromActive();
  }

  private sameBoard(snap: HistorySnap) {
    if (snap.columns !== this.columns || snap.activePageId !== this.activePageId) return false;
    if ((snap.sheetNote ?? "") !== this.sheetNote) return false;
    if (snap.pages.length !== this.pages.length) return false;
    return snap.pages.every(
      (page, index) =>
        page.id === this.pages[index]?.id &&
        page.frame === this.pages[index]?.frame &&
        (page.note ?? "") === (this.pages[index]?.note ?? "") &&
        (page.effect ?? "glide") === (this.pages[index]?.effect ?? "glide"),
    );
  }

  private beginChange() {
    this.showWelcome = false;
    if (!this.pending) this.pending = this.captureSnap();
  }

  private commitChange() {
    if (!this.pending) return;
    if (!sameElements(this.pending.elements, this.elements) || !this.sameBoard(this.pending)) {
      this.past.push(this.pending);
      if (this.past.length > 80) this.past.shift();
      this.future = [];
    }
    this.pending = null;
    this.syncHistory();
    this.scheduleSave();
  }

  private cancelChange() {
    if (!this.pending) return;
    this.restoreSnap(this.pending);
    this.pending = null;
  }

  private syncHistory() {
    this.canUndo = this.past.length > 0;
    this.canRedo = this.future.length > 0;
  }

  private readStorage() {
    const album = this.project ? this.project.album : readAlbum();
    if (!album) {
      const sketch = blankSketch();
      this.file = { version: 1, activeId: sketch.id, sketches: [sketch] };
      this.applySketch(sketch);
      // Only the first visit gets a hint. An empty sketch can be intentional.
      this.showWelcome = true;
      this.persist();
      return;
    }
    this.file = album;
    const active = album.sketches.find((sketch) => sketch.id === album.activeId) ?? album.sketches[0];
    this.applySketch(active);
    this.viewPinned = !this.project || Boolean(active.updatedAt || active.elements.length);
  }

  private applySketch(sketch: StoredSketch) {
    this.tool = "select";
    this.nudgeOpen = false;
    this.showWelcome = false;
    this.activeId = sketch.id;
    this.sketchName = sketch.name;
    this.paper = sketch.paper;
    this.sheet = sketch.sheet;
    this.frame = sketch.frame;
    this.pages = sketch.pages.map((page) => ({ ...page, note: page.note ?? "", effect: page.effect ?? "glide" }));
    this.columns = sketch.columns;
    this.sheetNote = sketch.note ?? "";
    this.activePageId = sketch.activePageId;
    this.syncFrameFromActive();
    this.paletteId = sketch.paletteId;
    this.elements = cloneElements(sketch.elements);
    this.view = { ...sketch.view };
    this.selection.clear();
    this.preview = null;
    this.editingTextId = null;
    this.refreshAlbum();
  }

  private captureActive() {
    const sketch = this.file.sketches.find((item) => item.id === this.activeId);
    if (!sketch) return;
    sketch.name = this.sketchName.trim() || "未命名草稿";
    sketch.paper = this.paper;
    sketch.sheet = this.sheet;
    sketch.frame = this.frame;
    sketch.pages = this.pages.map((page) => ({ ...page, note: page.note ?? "", effect: page.effect ?? "glide" }));
    sketch.columns = this.columns;
    sketch.note = this.sheetNote;
    sketch.activePageId = this.activePageId;
    sketch.paletteId = this.paletteId;
    // An older browser save timer may fire halfway through a cancellable erase.
    const stable = this.gesture.type === "erase" && this.pending ? this.pending.elements : this.elements;
    sketch.elements = cloneElements(this.project && this.editingTextId
      ? stable.filter((item) => item.id !== this.editingTextId || item.type !== "text" || item.text.trim())
      : stable);
    sketch.view = { ...this.view };
    sketch.updatedAt = Date.now();
  }

  private refreshAlbum() {
    this.album = this.file.sketches.map((sketch) => ({
      id: sketch.id,
      name: sketch.name,
      updatedAt: sketch.updatedAt,
      count: sketch.id === this.activeId ? this.elements.length : sketch.elements.length,
    }));
  }

  private scheduleSave() {
    if (typeof window === "undefined") return;
    if (this.project) return this.persist();
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.persist(), 280);
  }

  private persist() {
    if (!this.loaded || typeof window === "undefined") return;
    try {
      this.captureActive();
      if (this.project) this.project.write(this.file);
      else writeAlbum(this.file);
      this.refreshAlbum();
    } catch {
      this.showToast(this.project ? "未提交到 Orca，请先导出原稿" : "这页没能存进浏览器，先导出一份吧");
    }
  }

  private bindLifecycle() {
    if (this.lifecycleBound || typeof window === "undefined") return;
    this.lifecycleBound = true;
    window.addEventListener("beforeunload", () => this.persist());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.persist();
    });
  }

  setPlaying(id: string | null) {
    this.playingId = id;
    this.emit();
  }

  insertImage(src: string, name: string, width: number, height: number) {
    if (!isImageSrc(src)) {
      this.showToast("这张图放不上");
      return;
    }
    const fitted = fitBox(width, height, 420);
    this.placeMedia({
      ...this.styled(),
      type: "image",
      x: 0,
      y: 0,
      src,
      name: name.slice(0, 40) || "图片",
      ...fitted,
      fillStyle: "none",
    });
  }

  insertVideo(input: string) {
    const parsed = parseVideoUrl(input);
    if (!parsed) {
      this.showToast("只嵌 YouTube、哔哩哔哩，或 mp4 / webm 链接");
      return false;
    }
    this.placeMedia({
      ...this.styled(),
      type: "video",
      x: 0,
      y: 0,
      src: parsed.src,
      name: parsed.name,
      provider: parsed.provider,
      ...this.videoSize(),
      fillStyle: "none",
    });
    return true;
  }

  insertWeb(raw: string) {
    const url = safeWebUrl(raw);
    if (!url) return false;
    this.placeMedia({ ...this.styled(), type: "web", url, x: 0, y: 0, width: 360, height: 192, fillStyle: "none" });
    return true;
  }

  setLink(raw: string) {
    const selected = this.selected();
    if (selected.length !== 1) return false;
    const item = selected[0];
    const url = safeWebUrl(raw);
    if (!url && (raw.trim() || item.type === "web")) return false;
    this.beginChange();
    if (item.type === "web" && url) item.url = url;
    else if (url) item.link = url;
    else delete item.link;
    this.commitChange();
    this.emit();
    return true;
  }

  insertVideoFile(src: string, name: string) {
    if (!isVideoSrc(src, "file")) {
      this.showToast("这个视频打不开");
      return;
    }
    this.placeMedia({
      ...this.styled(),
      type: "video",
      x: 0,
      y: 0,
      src,
      name: name.slice(0, 40) || "视频",
      provider: "file",
      ...this.videoSize(),
      fillStyle: "none",
    });
    this.showToast("本地视频只在这次打开里播放");
  }

  convertStroke() {
    const targets = this.selected().filter((element) => element.type === "draw");
    const last = this.elements.at(-1);
    if (!targets.length && this.tool === "draw" && last?.type === "draw") targets.push(last);
    if (!targets.length) {
      this.showToast("先选中一条随手画");
      return;
    }
    this.beginChange();
    let changed = false;
    this.elements = this.elements.map((element) => {
      if (!targets.some((target) => target.id === element.id)) return element;
      const next = recognizeDraw(element);
      if (!next) return element;
      changed = true;
      return next;
    });
    if (!changed) {
      this.cancelChange();
      this.showToast("这笔画还看不出方、圆或直线");
      return;
    }
    this.commitChange();
    this.showToast("转成形状了");
    this.emit();
  }

  pruneLaser() {
    const now = Date.now();
    if (!this.laser.length) return;
    const tip = this.laser[this.laser.length - 1];
    if (this.gesture.type === "laser") tip.at = now;
    this.laser = this.laser.filter((point) => now - point.at < 740);
  }

  private videoSize() {
    const room = this.width - this.stage.left - this.stage.right - 48;
    const width = Math.max(220, Math.min(480, room));
    return { width, height: Math.round((width * 9) / 16) };
  }

  private placeMedia(element: SceneElement) {
    const center = {
      x: (this.width / 2 - this.view.x) / this.view.zoom,
      y: (this.height / 2 - this.view.y) / this.view.zoom,
    };
    const nudge = this.stickerShift;
    this.stickerShift = (this.stickerShift + 28) % 140;
    element.x = center.x - element.width / 2 + nudge;
    element.y = center.y - element.height / 2 + nudge;
    this.notePage(center);
    this.beginChange();
    this.elements = [...this.elements, element];
    this.selection = new Set([element.id]);
    this.tool = "select";
    this.commitChange();
    this.emit();
  }

  private pour(world: Point) {
    const hit = this.hitElement(world);
    if (!hit || (hit.type !== "rect" && hit.type !== "ellipse" && hit.type !== "diamond")) {
      this.showToast("油漆倒在方、圆、菱形上");
      return;
    }
    this.beginChange();
    hit.fillStyle = this.style.fillStyle === "none" ? "solid" : this.style.fillStyle;
    hit.fill = this.style.fill !== "transparent" ? this.style.fill : this.style.stroke;
    hit.fillGap = this.style.fillGap;
    this.selection = new Set([hit.id]);
    this.commitChange();
    this.releaseTool();
    this.emit();
  }

  private finishLasso() {
    const polygon = this.lasso ?? [];
    this.lasso = null;
    if (polygon.length < 3) {
      this.releaseTool();
      this.emit();
      return;
    }
    const next = new Set<string>();
    for (const element of this.elements) {
      const bounds = elementBounds(element);
      const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      if (insidePolygon(center, polygon)) next.add(element.id);
    }
    this.selection = next;
    this.inspected = next;
    this.syncStyleFromSelection();
    this.releaseTool();
    this.emit();
  }

  showToast(message: string) {
    this.toast = message;
    if (typeof window !== "undefined") {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = window.setTimeout(() => {
        this.toast = null;
        this.emit();
      }, 2600);
    }
    this.emit();
  }

  private emit() {
    this.refreshAlbum();
    for (const listener of this.listeners) listener();
  }
}

function fitBox(width: number, height: number, maxEdge: number) {
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return {
    width: Math.max(48, width * scale),
    height: Math.max(48, height * scale),
  };
}

function insidePolygon(point: Point, polygon: Point[]) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const current = polygon[index];
    const prior = polygon[previous];
    const crosses = current.y > point.y !== prior.y > point.y;
    if (!crosses) continue;
    const x = ((prior.x - current.x) * (point.y - current.y)) / (prior.y - current.y) + current.x;
    if (point.x < x) inside = !inside;
  }
  return inside;
}

function normalizeBox(origin: Point, current: Point): Box {
  return {
    x: Math.min(origin.x, current.x),
    y: Math.min(origin.y, current.y),
    width: Math.abs(current.x - origin.x),
    height: Math.abs(current.y - origin.y),
  };
}
