"use client";

import { chooseFont } from "./font-download";
import { needsPack } from "@/lib/editor/fontfaces";

import "./pages.css";
import { Inspector, LinkEditor } from "./properties";

import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpRight,
  ArrowUpToLine,
  BookOpen,
  Circle,
  Copy,
  Diamond,
  Crosshair,
  Eraser,
  FileText,
  Globe,
  Hand,
  Lasso,
  PaintBucket,
  Play,
  HelpCircle,
  ImageDown,
  ImagePlus,
  Plus,
  BookMarked,
  FileJson,
  FolderOpen,
  Share2,
  ChevronDown,
  ChevronUp,
  Lock,
  LockOpen,
  Minus,
  MousePointer2,
  Pencil,
  Redo2,
  Square,
  Trash2,
  Type,
  Undo2,
  Shuffle,
  Sticker,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { exportJson, exportPng } from "@/lib/editor/export";
import { NotebookDialog } from "@/components/editor/notebook-dialog";
import { packImage } from "@/lib/editor/media";
import type { SketchEngine } from "@/lib/editor/engine";
import { fontFamilyCss } from "@/lib/editor/font";
import { StickerLibrary } from "@/components/editor/library";
import { FILLS, frameById, FRAMES, MAX_PAGES, INKS, INSTRUMENTS, isDarkSheet, isPageFrame, PALETTES, paletteById, PAPERS, SHEETS, TEXT_FONTS, TOOLS } from "@/lib/editor/palette";
import { formatWhen } from "@/lib/editor/storage";
import type { FrameId, Instrument, PageEffect, Tool } from "@/lib/editor/types";
import { cn } from "@/lib/utils";

const ICONS: Record<Tool, LucideIcon> = {
  select: MousePointer2,
  hand: Hand,
  rect: Square,
  ellipse: Circle,
  diamond: Diamond,
  arrow: ArrowUpRight,
  line: Minus,
  draw: Pencil,
  text: Type,
  eraser: Eraser,
  frame: FileText,
  lasso: Lasso,
  laser: Crosshair,
  bucket: PaintBucket,
};

type Shelf = "pen" | "ink" | "paper" | "type";
type PanelContext = "text" | "shape" | "media" | "fill" | "eraser" | "page" | "idle";

const CONTEXT_SECTIONS: Record<PanelContext, Shelf[]> = {
  text: ["type", "ink"],
  shape: ["pen", "ink"],
  media: ["paper"],
  fill: ["ink"],
  eraser: ["pen"],
  page: ["paper"],
  idle: ["paper"],
};

const TAB_COLORS: Record<Shelf, string> = {
  pen: "#e0e0f0",
  ink: "#e0e0f0",
  paper: "#e0e0f0",
  type: "#e0e0f0",
};

const GROUPS: Tool[][] = [
  ["select", "hand"],
  ["rect", "diamond", "ellipse", "arrow", "line"],
  ["draw", "text", "eraser"],
  ["frame", "lasso", "laser", "bucket"],
];

export function EditorChrome({
  engine,
  albumOpen,
  onAlbumOpenChange,
  insertOpen,
  setInsertOpen,
  helpOpen,
  onHelpOpenChange,
  onImport,
  presenting,
  onPresent,
  onStopPresent,
}: {
  engine: SketchEngine;
  albumOpen: boolean;
  onAlbumOpenChange: (open: boolean) => void;
  insertOpen: boolean;
  setInsertOpen: (open: boolean) => void;
  helpOpen: boolean;
  onHelpOpenChange: (open: boolean) => void;
  onImport: () => void;
  presenting: boolean;
  onPresent: () => void;
  onStopPresent: () => void;
}) {
  const selected = engine.elements.filter((element) => engine.selection.has(element.id));
  const onlyText = selected.length > 0 && selected.every((element) => element.type === "text");
  const fontSize = selected.find((element) => element.type === "text");
  const textFaces = selected.flatMap((element) => (element.type === "text" ? [element.font] : []));
  const activeFont = textFaces.length
    ? textFaces.every((font) => font === textFaces[0])
      ? textFaces[0]
      : null
    : engine.style.textFont;
  const showFonts = engine.tool === "text" || textFaces.length > 0 || Boolean(engine.editingTextId);
  const night = isDarkSheet(engine.sheet);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [videoUrl, setVideoUrl] = useState("");
  const [shelf, setShelf] = useState<Shelf>("pen");
  const [shelfOpen, setShelfOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(min-width: 768px)");
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  const loadSample = () => {
    if (!wide) setShelfOpen(false);
    onHelpOpenChange(false);
    engine.loadSample();
  };
  const [paperPane, setPaperPane] = useState<"pages" | "palette" | "ground">("pages");
  // The panel follows what you are working on: the tool in hand, or what is selected.
  const drawing = new Set(["rect", "ellipse", "diamond", "arrow", "line", "draw"]);
  const context: PanelContext = showFonts
    ? "text"
    : selected.length > 0
      ? selected.some((element) => element.type !== "image" && element.type !== "video" && element.type !== "web")
        ? "shape"
        : "media"
      : drawing.has(engine.tool)
        ? "shape"
        : engine.tool === "bucket"
          ? "fill"
          : engine.tool === "eraser"
            ? "eraser"
            : engine.tool === "frame"
              ? "page"
              : "idle";
  const [manualShelf, setManualShelf] = useState<Shelf | null>(null);
  const picked = engine.inspectingSelection && selected.length > 0;
  const mode = engine.editingTextId ? "typing" : engine.preview ? "drawing" : picked ? "picked-" + context : engine.tool;
  const [lastMode, setLastMode] = useState(mode);
  if (mode !== lastMode) {
    setLastMode(mode);
    setManualShelf(null);
    setShelfOpen(picked);
    if (context === "page") setPaperPane("pages");
  }
  const sections: Shelf[] = manualShelf && !(wide && manualShelf === "pen")
    ? [manualShelf]
    : context === "idle" && wide
      ? []
      : CONTEXT_SECTIONS[context];
  // Keep tool-specific controls reachable without opening element properties while creating.
  const toolOptions = context === "page" || context === "eraser" || context === "fill";
  const panelOpen = !engine.editingTextId && (wide ? picked || toolOptions || !!manualShelf : shelfOpen);
  const panelShown = panelOpen && sections.length > 0;
  const toggleToolSettings = () => {
    if (context === "shape" || context === "text") {
      setManualShelf(prev => prev === "pen" ? null : "pen");
    }
  };
  const freehand = selected.length ? selected.every(el => el.type === "draw") : engine.tool === "draw";
  const inspector = context === "text" || context === "eraser" || context === "media" || (context === "shape" && !freehand)
    ? context : null;
  const useInspector = panelOpen && inspector && (!manualShelf || (manualShelf !== "paper" &&
    (manualShelf === "pen" || (manualShelf === "type" && context === "text"))));
  const shown = (id: Shelf) => panelOpen && !useInspector && sections.includes(id);
  const sectionStyle = (id: Shelf): CSSProperties => ({ order: sections.indexOf(id) + 2 });
  const sectionRule = (id: Shelf) =>
    sections.indexOf(id) > 0 ? "mt-1 border-t-2 border-dashed border-[#151515]/12 pt-2" : "";
  const strokeOnly = new Set(["line", "arrow", "draw", "text"]);
  const fillable = selected.length
    ? selected.some((element) => !strokeOnly.has(element.type))
    : context !== "text" && !strokeOnly.has(engine.tool);
  const toolLabel = TOOLS.find((tool) => tool.id === engine.tool)?.label ?? "";
  const tip = engine.space
    ? "松开空格返回原工具"
    : engine.editingTextId
      ? "回车换行 · ⌘ / Ctrl + 回车完成 · Esc 取消"
      : engine.tool === "select"
        ? selected.length ? "Alt 拖动复制 · 方向键微调 · Esc 取消选择" : ""
        : wide && (drawing.has(engine.tool) || engine.tool === "text")
          ? "再点当前工具调样式 · Esc 回到选择"
        : ["draw", "eraser", "laser", "hand"].includes(engine.tool)
          ? "按 V 或 Esc 回到选择"
          : engine.toolLocked ? "连续绘制中 · Q 解锁" : "完成后回到选择 · Q 连续绘制";
  const contextLabel = manualShelf
    ? null
    : selected.length > 0
      ? `选中的 ${selected.length} 个`
      : context === "page" || context === "idle"
        ? "纸和页面"
        : toolLabel;
  const shelves: { id: Shelf; label: string }[] = [
    { id: "pen", label: "笔" },
    { id: "ink", label: "墨" },
    { id: "paper", label: "纸" },
    { id: "type", label: "字" },
  ];
  const inks = paletteById(engine.paletteId)?.inks ?? INKS;
  const headerRef = useRef<HTMLElement>(null);
  const toolsRef = useRef<HTMLElement>(null);
  const shelfRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (presenting) return;
    const measure = () => {
      const header = headerRef.current?.getBoundingClientRect();
      const tools = toolsRef.current?.getBoundingClientRect();
      const shelf = shelfRef.current?.getBoundingClientRect();
      const toolsVisible = Boolean(tools && tools.width > 8 && tools.height > 8);
      const shelfOnLeft = window.matchMedia("(min-width: 768px)").matches;
      let right = 16;
      for (const label of ["贴纸库"]) {
        const box = document.querySelector(`aside[aria-label='${label}']`)?.getBoundingClientRect();
        if (box && box.width > 8) right = Math.max(right, window.innerWidth - box.left + 12);
      }
      engine.setStage({
        top: toolsVisible && tools && header ? Math.max(header.bottom, tools.bottom) + 8 : header && header.height > 0 ? header.bottom + 8 : 72,
        left: shelfOnLeft && shelf && shelf.width > 8 ? shelf.right + 12 : 16,
        bottom: shelfOnLeft ? 64 : shelf && shelf.height > 0 ? Math.max(16, window.innerHeight - shelf.top + 8) : 16,
        right,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    for (const node of [headerRef.current, toolsRef.current, shelfRef.current]) {
      if (node) observer.observe(node);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [engine, libraryOpen, shelf, shelfOpen, paperPane, presenting, panelShown]);

  if (presenting) {
    return (
      <PresentDeck engine={engine} onStop={onStopPresent} />
    );
  }

  return (
    <>
      <header
        ref={headerRef}
        className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:p-4"
      >
        <div className="pointer-events-auto dock hidden items-center gap-2.5 p-1.5 min-[22rem]:flex md:pr-3.5">
          <span className="seal" aria-hidden>
            纸
          </span>
          <div className="sr-only min-[30rem]:not-sr-only sm:sr-only md:not-sr-only">
            <div className="font-kuaile text-[1.7rem] leading-none whitespace-nowrap text-[#151515]">纸间</div>
            <div className="mono-label mt-1 hidden text-[10px] text-[#151515]/70 sm:block">
              SKETCHBOOK · 手绘草稿室
            </div>
          </div>
        </div>

        <div className="pointer-events-auto dock hidden items-center gap-1 py-1 pr-1 pl-2 sm:flex md:hidden">
          <Input
            aria-label="草稿名称"
            value={engine.sketchName}
            onChange={(event) => engine.rename(event.target.value)}
            onBlur={() => {
              if (!engine.sketchName.trim()) engine.rename("未命名草稿");
            }}
            className="font-hand h-9 w-32 border-transparent bg-transparent text-center text-xl shadow-none focus-visible:border-[#151515]/40"
          />
          <Button
            type="button"
            size="sm"
            className="h-8 gap-1 rounded-lg px-3"
            onClick={() => engine.newSketch()}
          >
            <Plus />
            {engine.project ? "加一张" : "新建"}
          </Button>
        </div>

        <div className="pointer-events-auto dock flex items-center gap-0.5 p-1">
          <IconTip label="撤销" shortcut="⌘/Ctrl Z">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="撤销" className="md:hidden" disabled={!engine.canUndo} onClick={() => engine.undo()}>
              <Undo2 />
            </Button>
          </IconTip>
          <IconTip label="重做" shortcut="⌘/Ctrl Shift Z">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="重做" className="md:hidden" disabled={!engine.canRedo} onClick={() => engine.redo()}>
              <Redo2 />
            </Button>
          </IconTip>
          <span className="contents md:hidden">
            <DockRule />
          </span>
          <IconTip label={libraryOpen ? "收起贴纸库" : "贴纸库"}>
            <Button
              type="button"
              size="icon-sm"
              variant={libraryOpen ? "default" : "ghost"}
              aria-pressed={libraryOpen}
              aria-label="贴纸库"
              onClick={() => setLibraryOpen((open) => !open)}
            >
              <Sticker />
            </Button>
          </IconTip>
          <IconTip label={engine.project ? "插入图片或网页" : "插入图片、视频或网页"} shortcut="9">
            <Button
              type="button"
              size="icon-sm"
              variant={insertOpen ? "default" : "ghost"}
              aria-pressed={insertOpen}
              aria-label="插入"
              onClick={() => setInsertOpen(true)}
            >
              <ImagePlus />
            </Button>
          </IconTip>
          <IconTip label="插入网页" shortcut="9">
            <Button type="button" size="icon-sm" variant="ghost" className="zj-web-button"
              aria-label="添加网页" onClick={() => setInsertOpen(true)}>
              <Globe /><span>网页</span>
            </Button>
          </IconTip>
          <IconTip label={albumOpen ? "收起册页" : "册页"}>
            <Button
              type="button"
              size="icon-sm"
              variant={albumOpen ? "default" : "ghost"}
              aria-pressed={albumOpen}
              aria-label="册页"
              onClick={() => onAlbumOpenChange(!albumOpen)}
            >
              <BookOpen />
            </Button>
          </IconTip>
          <IconTip label="播放" shortcut="F5">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="播放" onClick={onPresent}>
              <Play />
            </Button>
          </IconTip>
          <DockRule />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5 px-1.5 min-[26rem]:px-2.5">
                <Share2 />
                <span className="sr-only min-[26rem]:not-sr-only">导出</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem className="items-start py-2" onSelect={() => setNotebookOpen(true)}>
                <BookMarked className="mt-0.5" />
                <span className="flex flex-col">
                  <span>导出笔记本…</span>
                  <span className="text-[11px] text-[#8b8b94]">预览翻页效果，选装订样式</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void exportPng(engine)}>
                <ImageDown />
                只导出这一页 PNG
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => exportJson(engine)}>
                <FileJson />
                原稿 JSON
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={onImport}>
                <FolderOpen />
                打开文件…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => engine.clearPage()}>
                <Trash2 />
                清空这页
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <IconTip label="怎么用">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="怎么用" onClick={() => onHelpOpenChange(true)}>
              <HelpCircle />
            </Button>
          </IconTip>
          <IconTip label="回到整张">
            <button
              type="button"
              className="ml-0.5 hidden h-8 rounded-lg px-2 font-mono text-xs text-[#151515]/75 tabular-nums hover:bg-[#ececf3]"
              onClick={() => engine.resetView()}
            >
              {Math.round(engine.view.zoom * 100)}%
            </button>
          </IconTip>
        </div>
      </header>

      <nav
        ref={toolsRef}
        aria-label="工具"
        className="pointer-events-auto absolute top-[4.9rem] left-1/2 z-20 hidden -translate-x-1/2 md:block xl:top-4"
      >
        <div className="dock flex items-center gap-1 p-1.5">
          <ToolDock engine={engine} direction="horizontal" bare hints onRepeat={toggleToolSettings} />
          <div className="mx-0.5 h-7 w-px shrink-0 bg-[#151515]/10" />
          <IconTip label="纸和页面">
            <Button
              type="button"
              size="sm"
              variant={manualShelf === "paper" ? "default" : "ghost"}
              aria-pressed={manualShelf === "paper"}
              className="font-kuaile h-9 px-2.5 text-base"
              onClick={() => setManualShelf(manualShelf === "paper" ? null : "paper")}
            >
              纸
            </Button>
          </IconTip>
        </div>
      </nav>

      <div className="pointer-events-auto absolute bottom-4 left-4 z-20 hidden items-center gap-2 md:flex">
        <div className="dock flex items-center gap-0.5 p-1">
          <IconTip label="回到整张">
            <button
              type="button"
              className="h-8 rounded-lg px-2.5 font-mono text-xs text-[#151515]/80 tabular-nums hover:bg-[#ececf3]"
              onClick={() => engine.resetView()}
            >
              {Math.round(engine.view.zoom * 100)}%
            </button>
          </IconTip>
        </div>
        <div className="dock flex items-center gap-0.5 p-1">
          <IconTip label="撤销" shortcut="⌘/Ctrl Z">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="撤销" disabled={!engine.canUndo} onClick={() => engine.undo()}>
              <Undo2 />
            </Button>
          </IconTip>
          <IconTip label="重做" shortcut="⌘/Ctrl Shift Z">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="重做" disabled={!engine.canRedo} onClick={() => engine.redo()}>
              <Redo2 />
            </Button>
          </IconTip>
        </div>
        <div className="dock flex items-center gap-1 py-1 pr-1 pl-2">
          <Input
            aria-label="草稿名称"
            value={engine.sketchName}
            onChange={(event) => engine.rename(event.target.value)}
            onBlur={() => {
              if (!engine.sketchName.trim()) engine.rename("未命名草稿");
            }}
            className="font-hand h-8 w-40 border-transparent bg-transparent text-center text-lg shadow-none focus-visible:border-[#151515]/40"
          />
          <Button type="button" size="sm" className="h-8 gap-1 rounded-lg px-3" onClick={() => engine.newSketch()}>
            <Plus />
            {engine.project ? "加一张" : "新建"}
          </Button>
        </div>
      </div>


      {libraryOpen && (
        <StickerLibrary engine={engine} onClose={() => setLibraryOpen(false)} />
      )}

      {picked && !engine.flightKind() && (
        <div className="pointer-events-auto absolute top-[4.6rem] left-1/2 z-20 flex -translate-x-1/2 sm:top-20 md:hidden">
          <div className="dock flex items-center gap-0.5 p-1">
            <IconTip label="再抖一下">
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => engine.reseed()}>
                <Shuffle />
              </Button>
            </IconTip>
            <IconTip label="放到最前">
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => engine.bring("front")}>
                <ArrowUpToLine />
              </Button>
            </IconTip>
            <IconTip label="放到最后">
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => engine.bring("back")}>
                <ArrowDownToLine />
              </Button>
            </IconTip>
            <IconTip label="复制">
              <Button type="button" size="icon-sm" variant="ghost" onClick={() => engine.duplicate()}>
                <Copy />
              </Button>
            </IconTip>
            <Button type="button" size="sm" variant="destructive" className="h-9" onClick={() => engine.deleteSelection()}>
              <Trash2 />
              删除
            </Button>
            {selected.some((element) => element.type === "draw") && (
              <Button type="button" size="sm" variant="ghost" onClick={() => engine.convertStroke()}>
                转形状
              </Button>
            )}
            {selected.some((element) => element.type === "video") && (
              <Button
                type="button"
                size="sm"
                variant={engine.playingId ? "default" : "ghost"}
                onClick={() => {
                  const video = selected.find((element) => element.type === "video");
                  if (!video) return;
                  engine.setPlaying(engine.playingId === video.id ? null : video.id);
                }}
              >
                <Play />
                {engine.playingId ? "停" : "播放"}
              </Button>
            )}
          </div>
        </div>
      )}

      {engine.showWelcome && engine.canLoadSample && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center px-6 pb-24 md:pb-0">
          <div className={cn("max-w-md text-center", night ? "text-[#f3ecdf]" : "text-[#151515]")}>
            <div className="relative inline-block">
              <span className="absolute inset-x-[-0.6rem] bottom-3 h-7 -rotate-2 rounded-sm bg-[#e0e0f0]" aria-hidden />
              <span className="font-kuaile relative text-8xl leading-none text-[#151515] sm:text-9xl">纸</span>
            </div>
            <p className="font-kuaile mt-3 text-4xl">在纸上想事情</p>
            <p className={cn("mt-3 text-sm leading-6", night ? "text-[#f3ecdf]/75" : "text-[#6b6b74]")}>
              <span className="md:hidden">在底部挑一支笔，或先试试示例。</span>
              <span className="hidden md:inline">按 P 随手画，按 V 选择。按 ? 查看快捷键。</span>
            </p>
            <div className="mt-5 flex justify-center gap-3">
              <Button
                type="button"
                className="pointer-events-auto h-10 rounded-xl px-5 shadow-[3px_3px_0_rgba(21,21,21,0.3)]"
                onClick={() => engine.setTool("draw")}
              >
                直接画
              </Button>
              <Button
                type="button"
                variant="outline"
                className="pointer-events-auto h-10 rounded-xl border-[#151515] px-4"
                onClick={loadSample}
              >
                铺开一张试笔
              </Button>
            </div>
          </div>
        </div>
      )}

      <div
        ref={shelfRef}
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-x-auto md:top-36 md:bottom-20 md:left-4 md:items-start md:justify-start md:p-0 xl:top-[5.6rem]",
          (!engine.loaded || (wide && !panelShown)) && "md:hidden",
          sections.length === 0 && "md:hidden",
          !manualShelf && context === "idle" && "md:hidden",
        )}
      >
        <div className="pointer-events-auto dock flex w-[min(42rem,calc(100vw-1.5rem))] flex-col gap-1.5 p-1.5 md:max-h-full md:w-auto">
          <div className="min-w-0 md:hidden">
            <ToolDock engine={engine} direction="horizontal" bare />
          </div>
          <div className="zj-panel ink-scroll flex min-w-0 flex-col gap-1.5 md:w-[15.5rem] md:overflow-y-auto md:p-2">
          <div className="flex items-center gap-1.5 rounded-xl border-b-2 border-[#151515]/15 px-1 pt-1 pb-1.5 md:hidden" role="tablist" aria-label="纸条">
            {shelves.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={panelOpen && sections.includes(tab.id)}
                className="index-tab h-9 flex-1 text-[#151515]"
                style={{ "--tab": TAB_COLORS[tab.id] } as CSSProperties}
                onClick={() => {
                  // on phones the active tab folds the strip away; on the side panel tabs only switch
                  const phone = !window.matchMedia("(min-width: 768px)").matches;
                  if (phone && shelfOpen && sections.length === 1 && sections[0] === tab.id) setShelfOpen(false);
                  else {
                    setShelf(tab.id);
                    setManualShelf(tab.id);
                    setShelfOpen(true);
                  }
                }}
              >
                {tab.label}
              </button>
            ))}
            <IconTip label={shelfOpen ? "收起纸条" : "展开纸条"}>
              <button
                type="button"
                aria-label={shelfOpen ? "收起纸条" : "展开纸条"}
                aria-expanded={shelfOpen}
                className="grid size-9 shrink-0 place-items-center rounded-lg text-[#6b6b74] md:hidden hover:bg-[#ffffff]/70 hover:text-[#151515] [&_svg]:size-4"
                onClick={() => setShelfOpen((open) => !open)}
              >
                {shelfOpen ? <ChevronDown /> : <ChevronUp />}
              </button>
            </IconTip>
          </div>

          {panelOpen && contextLabel && (
            <div className="mono-label order-1 flex items-center gap-1.5 px-1 pt-0.5 text-[#151515]/70 md:hidden">
              <span className="size-1.5 rounded-full bg-[#6667ab]" aria-hidden />
              在设置：{contextLabel}
            </div>
          )}
          {picked && panelOpen && manualShelf !== "paper" && (
            <div className="sticky top-0 z-10 order-1 hidden items-center justify-between border-b-2 border-dashed border-[#151515]/12 bg-white pb-2 md:flex">
              <span className="flex items-center gap-2 text-sm">
                <span className="size-2 rounded-full bg-[#6667ab]" aria-hidden />
                已选 {selected.length} 个
              </span>
              <Button type="button" size="sm" variant="destructive" className="h-9" onClick={() => engine.deleteSelection()}>
                <Trash2 />
                删除
              </Button>
            </div>
          )}
          {useInspector && <Inspector engine={engine} selected={selected} kind={inspector} key={inspector} />}
          {shown("pen") && (
            <div style={sectionStyle("pen")} className={sectionRule("pen")}>
              <PanelLabel>笔</PanelLabel>
              <div className="grid grid-cols-3 gap-1 sm:grid-cols-6 md:grid-cols-3">
                {(Object.keys(INSTRUMENTS) as Instrument[]).map((instrument) => {
                  const active = engine.style.instrument === instrument;
                  return (
                    <Button
                      key={instrument}
                      type="button"
                      size="sm"
                      variant={active ? "default" : "ghost"}
                      aria-pressed={active}
                      className="h-auto flex-col gap-1 py-2"
                      onClick={() => engine.applyStyle({ instrument })}
                    >
                      <StrokePreview instrument={instrument} />
                      {INSTRUMENTS[instrument].label}
                    </Button>
                  );
                })}
              </div>
              <ShelfSlider
                label="粗细"
                min={0.8}
                max={12}
                step={0.2}
                value={engine.style.strokeWidth}
                onChange={(value) => engine.applyStyle({ strokeWidth: value })}
              />
            </div>
          )}

          {shown("ink") && (
            <div style={sectionStyle("ink")} className={cn("ink-scroll max-h-[min(16rem,36dvh)] overflow-y-auto md:max-h-none md:overflow-visible", sectionRule("ink"))}>
              <PanelLabel>{context === "text" ? "字的颜色" : "描边"}</PanelLabel>
              <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-5 md:grid-cols-6">
                {inks.map((ink) => (
                  <Swatch
                    key={ink.value}
                    label={ink.name}
                    color={ink.value}
                    active={engine.style.stroke.toLowerCase() === ink.value}
                    onClick={() => engine.applyStyle({ stroke: ink.value })}
                  />
                ))}
                <ColorWell
                  label="自定"
                  value={toHex(engine.style.stroke)}
                  onChange={(value) => engine.applyStyle({ stroke: value })}
                />
              </div>
              {fillable && <PanelLabel>填充</PanelLabel>}
              {fillable && <div className="mt-2 flex flex-wrap gap-1 md:mt-0 md:grid md:grid-cols-5">
                {FILLS.map((fill) => (
                  <Button
                    key={fill.id}
                    type="button"
                    variant={engine.style.fillStyle === fill.id ? "default" : "ghost"}
                    aria-pressed={engine.style.fillStyle === fill.id}
                    className="h-10 md:h-9 md:px-0 md:text-[13px]"
                    onClick={() => engine.applyStyle({ fillStyle: fill.id })}
                  >
                    {fill.label}
                  </Button>
                ))}
              </div>}
              {fillable && engine.style.fillStyle !== "none" && (
                <div className="mt-2">
                  <div className="px-1 text-xs text-[#6b6b74] md:hidden">填色</div>
                  <PanelLabel>填色</PanelLabel>
                  <div className="mt-1 grid grid-cols-4 gap-1.5 sm:grid-cols-5 md:mt-0 md:grid-cols-6">
                    {inks.map((ink) => (
                      <Swatch
                        key={`fill-${ink.value}`}
                        label={ink.name}
                        color={ink.value}
                        active={engine.style.fill.toLowerCase() === ink.value}
                        onClick={() => engine.applyStyle({ fill: ink.value })}
                      />
                    ))}
                    <ColorWell
                      label="自定"
                      value={toHex(engine.style.fill === "transparent" ? engine.style.stroke : engine.style.fill)}
                      onChange={(value) => engine.applyStyle({ fill: value })}
                    />
                  </div>
                </div>
              )}
              {(engine.style.fillStyle === "hachure" ||
                engine.style.fillStyle === "cross-hatch" ||
                engine.style.fillStyle === "dots") && (
                <ShelfSlider
                  label="间隙"
                  min={4}
                  max={36}
                  step={1}
                  value={engine.style.fillGap}
                  onChange={(value) => engine.applyStyle({ fillGap: value })}
                />
              )}
              <ShelfSlider
                label="浓淡"
                min={0.2}
                max={1}
                step={0.05}
                value={engine.style.opacity}
                onChange={(value) => engine.applyStyle({ opacity: value })}
              />
            </div>
          )}

          {shown("paper") && (
            <section style={sectionStyle("paper")} className={cn("zj-pages", sectionRule("paper"))}>
              <div className="zj-pages-tabs" role="tablist" aria-label="纸的内容">
                {([["pages", "页面"], ["palette", "配色"], ["ground", "纸色"]] as const).map(([id, label]) => (
                  <button key={id} type="button" role="tab" aria-selected={paperPane === id}
                    onClick={() => setPaperPane(id)}>
                    {label}
                  </button>
                ))}
              </div>

              {paperPane === "pages" && <PagesPane key={engine.activeId} engine={engine} />}

              {paperPane === "palette" && (
                <div className="zj-pages-palettes">
                  {PALETTES.map((palette) => {
                    const active = engine.paletteId === palette.id;
                    return (
                      <button key={palette.id} type="button" aria-pressed={active}
                        title={palette.note} onClick={() => engine.applyPalette(palette.id)}>
                        <span className="zj-pages-title">
                          {palette.name}
                          {active && <span aria-hidden>✓</span>}
                        </span>
                        <span className="zj-pages-colors" aria-hidden>
                          <span style={{ background: palette.sheet }} />
                          {palette.inks.map((ink) => <span key={ink.value} style={{ background: ink.value }} />)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {paperPane === "ground" && (
                <div className="zj-pages-body">
                  <div className="zj-pages-sheets">
                    {SHEETS.map((sheet) => (
                      <button key={sheet.value} type="button"
                        aria-pressed={engine.sheet.toLowerCase() === sheet.value}
                        onClick={() => engine.setSheet(sheet.value)}>
                        <span style={{ background: sheet.value }} />
                        {sheet.name}
                      </button>
                    ))}
                    <label>
                      <input type="color" aria-label="自定纸色" value={toHex(engine.sheet)}
                        onChange={(event) => engine.setSheet(event.target.value)} />
                      <span aria-hidden />
                      自定
                    </label>
                  </div>
                  <div className="zj-pages-grounds" role="group" aria-label="纸张底纹">
                    {PAPERS.map((paper) => (
                      <button key={paper.id} type="button" aria-pressed={engine.paper === paper.id}
                        onClick={() => engine.setPaper(paper.id)}>
                        {paper.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {panelOpen && picked && manualShelf !== "paper" && (
            <div style={{ order: 99 }} className="zj-actions mt-1 border-t-2 border-dashed border-[#151515]/12 pt-2">
              <PanelLabel>图层</PanelLabel>
              <div className="flex gap-1">
                <PanelIcon label="放到最后" onClick={() => engine.bring("back")}><ArrowDownToLine /></PanelIcon>
                <PanelIcon label="往后一层" onClick={() => engine.bring("backward")}><ArrowDown /></PanelIcon>
                <PanelIcon label="往前一层" onClick={() => engine.bring("forward")}><ArrowUp /></PanelIcon>
                <PanelIcon label="放到最前" onClick={() => engine.bring("front")}><ArrowUpToLine /></PanelIcon>
              </div>
              <PanelLabel>操作</PanelLabel>
              <div className="flex flex-wrap gap-1">
                <PanelIcon label="复制" onClick={() => engine.duplicate()}><Copy /></PanelIcon>
                <PanelIcon label="再抖一下" onClick={() => engine.reseed()}><Shuffle /></PanelIcon>
                {selected.some((element) => element.type === "draw") && (
                  <Button type="button" size="sm" variant="ghost" className="h-9 bg-[#f1f1f5]" onClick={() => engine.convertStroke()}>
                    转形状
                  </Button>
                )}
                {selected.some((element) => element.type === "video") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9 bg-[#f1f1f5]"
                    onClick={() => {
                      const video = selected.find((element) => element.type === "video");
                      if (video) engine.setPlaying(engine.playingId === video.id ? null : video.id);
                    }}
                  >
                    <Play />
                    {engine.playingId ? "停" : "播放"}
                  </Button>
                )}
              </div>
              {selected.length === 1 && <LinkEditor engine={engine} item={selected[0]} key={selected[0].id} />}
            </div>
          )}

          {shown("type") && (
            <div style={sectionStyle("type")} className={sectionRule("type")}>
              <PanelLabel>字体</PanelLabel>
              <div className="ink-scroll grid max-h-[min(9.5rem,26dvh)] grid-cols-4 gap-1 overflow-y-auto sm:grid-cols-6 md:max-h-none md:grid-cols-3 md:overflow-visible">
                {TEXT_FONTS.map((font) => (
                  <Button
                    key={font.id}
                    type="button"
                    variant={activeFont === font.id ? "default" : "ghost"}
                    aria-pressed={activeFont === font.id}
                    className="h-10 px-1 text-[17px] font-normal md:h-9 md:text-[15px]"
                    style={{ fontFamily: fontFamilyCss(font.id) }}
                    title={needsPack(font.id) ? "下载并导入" + font.label : font.label}
                    onClick={() => chooseFont(engine, font.id)}
                  >
                    {font.label}
                  </Button>
                ))}
              </div>
              <PanelLabel>大小和间距</PanelLabel>
              {onlyText && fontSize?.type === "text" ? (
                <ShelfSlider
                  label="字号"
                  min={16}
                  max={120}
                  step={1}
                  value={fontSize.fontSize}
                  onChange={(value) => engine.setFontSize(value)}
                />
              ) : null}
              <ShelfSlider
                label="字距"
                min={-0.1}
                max={1}
                step={0.02}
                value={(fontSize?.type === "text" ? fontSize.letterSpacing : engine.style.letterSpacing) ?? 0}
                onChange={(value) => engine.setTextSpacing({ letterSpacing: value })}
              />
              <ShelfSlider
                label="行距"
                min={0.9}
                max={2.6}
                step={0.05}
                value={(fontSize?.type === "text" ? fontSize.lineHeight : engine.style.lineHeight) ?? 1.35}
                onChange={(value) => engine.setTextSpacing({ lineHeight: value })}
              />
            </div>
          )}
          </div>
        </div>
      </div>

      {albumOpen && (
        <>
          <button
            type="button"
            aria-label="关闭册页"
            className="absolute inset-0 z-20 cursor-default"
            onClick={() => onAlbumOpenChange(false)}
          />
          <aside className="dock absolute top-[5.6rem] left-3 z-30 flex max-h-[min(70dvh,34rem)] w-[min(100%-1.5rem,22rem)] flex-col p-3 sm:top-[5.6rem]">
            <div className="flex items-center justify-between gap-2 px-1">
              <h2 className="font-kuaile text-xl leading-none">册页</h2>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const previous = engine.activeId;
                  engine.newSketch();
                  if (engine.activeId !== previous) onAlbumOpenChange(false);
                }}
              >
                <Plus />
                新建草稿
              </Button>
            </div>
            <p className="px-1 pt-1 pb-2 text-xs text-[#6b6b74]">{engine.project ? "这些草稿都在当前 .zhijian 文件里。另建文件请点 Orca 顶部的 ＋。" : "都存在这台浏览器里，换设备前请先导出。"}</p>
            <ul className="soft-scroll flex flex-col gap-1 overflow-y-auto pr-1">
              {engine.album.map((sketch) => {
                const active = sketch.id === engine.activeId;
                return (
                  <li key={sketch.id}>
                    <div
                      className={cn(
                        "flex items-center gap-2 rounded-xl px-2 py-2",
                        active ? "bg-[#e0e0f0]" : "hover:bg-[#ececf3]",
                      )}
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => {
                          engine.openSketch(sketch.id);
                          onAlbumOpenChange(false);
                        }}
                      >
                        <div className="truncate text-sm font-medium">{sketch.name}</div>
                        <div className="text-[11px] text-[#6b6b74]">
                          {sketch.count} 笔 · {formatWhen(sketch.updatedAt)}
                        </div>
                      </button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`删除${sketch.name}`}
                        onClick={() => engine.deleteSketch(sketch.id)}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>
        </>
      )}

      <NotebookDialog engine={engine} open={notebookOpen} onOpenChange={setNotebookOpen} />

      <Dialog open={insertOpen} onOpenChange={setInsertOpen}>
        <DialogContent className="sm:max-w-md" onCloseAutoFocus={event => {
          event.preventDefault();
          document.querySelector<HTMLCanvasElement>('canvas[aria-label="画布"]')?.focus({ preventScroll: true });
        }}>
          <DialogHeader>
            <DialogTitle className="text-xl">{engine.project ? "插入图片或网页" : "插入图片、视频或网页"}</DialogTitle>
            <DialogDescription>{engine.project ? "图片会嵌入当前项目的画布文件，建议使用小图。" : "图片会留在这台浏览器里。视频用链接最稳，本地文件只在这次打开时播放。"}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <LinkEditor engine={engine} onDone={() => setInsertOpen(false)} />
            <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[#f1f1f5] px-3 py-3 text-sm">
              放一张图片
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  void packImage(file)
                    .then((packed) => {
                      engine.insertImage(packed.src, file.name, packed.width, packed.height);
                      setInsertOpen(false);
                    })
                    .catch(() => engine.showToast("这张图没能读出来"));
                }}
              />
            </label>
            {!engine.project && <>
            <label className="flex cursor-pointer items-center justify-between rounded-xl bg-[#f1f1f5] px-3 py-3 text-sm">
              放一个视频文件
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (!file) return;
                  engine.insertVideoFile(URL.createObjectURL(file), file.name);
                  setInsertOpen(false);
                }}
              />
            </label>
            <form
              className="flex flex-col gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                if (!engine.insertVideo(videoUrl)) return;
                setVideoUrl("");
                setInsertOpen(false);
              }}
            >
              <label className="text-[11px] tracking-[0.14em] text-[#6b6b74]" htmlFor="video-url">
                嵌一段视频
              </label>
              <input
                id="video-url"
                value={videoUrl}
                onChange={(event) => setVideoUrl(event.target.value)}
                placeholder="YouTube、哔哩哔哩，或 mp4 / webm 链接"
                aria-label="视频链接"
                className="w-full rounded-lg border border-[#e4d8c4] bg-[#f1f1f5] px-3 py-2 text-sm text-[#151515] outline-none placeholder:text-[#8b8b94]"
              />
              <Button type="submit" disabled={!videoUrl.trim()}>
                嵌到纸上
              </Button>
            </form>
            </>}
          </div>
        </DialogContent>
      </Dialog>

      {tip && !engine.toast && !libraryOpen && !albumOpen && (
        <div className="pointer-events-none absolute right-5 bottom-5 z-10 hidden rounded-full border border-black/10 bg-white/90 px-3 py-1.5 text-xs text-[#534d61] lg:block" role="status">
          {tip}
        </div>
      )}
      {engine.toast && (
        <div className="pointer-events-none absolute bottom-40 left-1/2 z-40 w-max max-w-[calc(100%-2rem)] -translate-x-1/2 md:bottom-24">
          <div className="dock px-4 py-2 text-sm">{engine.toast}</div>
        </div>
      )}

      <Dialog open={helpOpen} onOpenChange={onHelpOpenChange}>
        <DialogContent className="max-h-[86dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="text-xl">怎么动笔</DialogTitle>
            <DialogDescription>用选择工具点选文字、图形或笔迹，再点「删除」或按退格键。删错了可以撤销。</DialogDescription>
          </DialogHeader>
          {engine.canLoadSample && (
            <Button type="button" variant="outline" className="w-fit" onClick={loadSample}>
              铺开一张试笔
            </Button>
          )}
          <div className="grid gap-5 sm:grid-cols-[13rem_1fr]">
            <div className="flex flex-col gap-1.5 text-sm">
              {TOOLS.map((tool) => (
                <div key={tool.id} className="flex items-center justify-between gap-3">
                  <span>{tool.label}</span>
                  <kbd className="kbd">{tool.key}{tool.id === "draw" ? " / X" : ""}{tool.digit ? " / " + tool.digit : ""}</kbd>
                </div>
              ))}
              <div className="my-1 h-px bg-[#151515]/10" />
              {(
                [
                  ["撤销", "⌘/Ctrl Z"],
                  ["重做", "⌘/Ctrl Shift Z"],
                  ["再制一份", "⌘/Ctrl D"],
                  ["全选", "⌘/Ctrl A"],
                  ["删除选中内容", "⌫ / Delete"],
                  ["连续绘制", "Q"],
                  ["取消并回到选择", "Esc"],
                  ["临时平移", "空格拖动"],
                  ["适应画布 / 选区", "Shift 1 / 2"],
                  ["实际大小", "⌘/Ctrl 0"],
                  ["剪切", "⌘/Ctrl X"],
                  [engine.project ? "保存项目文件" : "导出草稿", "⌘/Ctrl S"],
                  ["快捷键帮助", "?"],
                  [engine.project ? "插入图片或网页" : "插入图片、视频或网页", "9"],
                  ["全屏播放", "F5"],
                ] as const
              ).map(([label, key]) => (
                <div key={label} className="flex items-center justify-between gap-3">
                  <span>{label}</span>
                  <kbd className="kbd">{key}</kbd>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-4 text-sm leading-6 text-[#4d453e]">
              <HelpBlock title="画">
                按 P 连续手写，抬笔后可继续下一笔。按 E 可选整物件或局部擦，整物件模式下按住 Option 或 Alt 划回可取消标记。按 F 打开页面，点「加一页」沿用当前尺寸。播放从第一页开始，按 ← 和 → 水平翻页，Esc 回到编辑。图形画好后自动选中。按 Q 锁定工具可连续画，再按一次解锁。随手画、橡皮和激光默认连续使用。按 Esc 取消当前操作并回到选择。按住 Alt 从中心画图形。按住 Shift 画正方形、正圆，或把线锁在 45 度。选中直线或箭头，拖中间的圆点能把线拉弯，Alt 点一下拿掉这个弯。选中随手画按 Shift+X 转成方、圆或直线。
              </HelpBlock>
              <HelpBlock title="写字">
                用选择工具双击空白处写字，回车换行，⌘ + 回车、Ctrl + 回车或点空白处完成，Esc 取消。选中文字后按回车继续改。点选写好的文字可以改样式。电脑上再点一次当前绘图或文字工具，可在落笔前调样式。字体有秀气、圆润、飘逸、随性、文青、小赖、快乐、龙藏、毛笔、行书、小薇、黄油、得意黑，以及楷体、宋体、黑体。字体都是开源可商用的。
              </HelpBlock>
              <HelpBlock title="纸和页">
                底部纸条分成笔、墨、纸，点一下当前那格可以收起。纸里可以加很多页，每页自己的比例；「每页一样大」会把所有页改成当前这页的尺寸。Alt 加左右方向键翻页。
              </HelpBlock>
              <HelpBlock title="导出笔记本">
                在「导出 › 导出笔记本」选好装订样式，点「预览笔记本」即可翻页。按 Esc 返回设置，确认后再导出网页或长图。所有页都放在同样大小的纸上，按最大的那页来。网页双击就能一页页翻，精装书是左右两页摊开；两种文件拖回纸间，都能接着改。
              </HelpBlock>
              <HelpBlock title="其他">
                按住 Alt 拖动是复制，Shift 拖动只走横竖，方向键微调。右键可以复制、删除、调层次。滚轮平移，捏合或按住 ⌘ / Ctrl 滚轮缩放，空格暂时变成手。{engine.project ? "按 ⌘ / Ctrl S 保存当前文件，自动保存跟随 Orca 设置。" : "草稿存在这台浏览器里，换设备前先导出。"}
              </HelpBlock>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ToolDock({
  engine,
  direction,
  bare = false,
  hints = false,
  onRepeat,
}: {
  engine: SketchEngine;
  onRepeat?: () => void;
  direction: "vertical" | "horizontal";
  bare?: boolean;
  hints?: boolean;
}) {
  const size = hints ? "relative size-10" : bare ? "size-11" : undefined;
  return (
    <div
      className={cn(
        "flex gap-1",
        hints ? "" : bare ? "w-full min-w-0" : "dock p-1.5",
        direction === "vertical"
          ? "max-h-[calc(100dvh-7rem)] flex-col flex-wrap items-start overflow-y-auto"
          : "ink-scroll max-w-full flex-row",
      )}
    >
      <div className={cn("flex min-w-0 gap-1", !hints && "ink-scroll flex-1 overflow-x-auto", direction === "vertical" && "flex-col")}>
        {GROUPS.map((group, groupIndex) => (
          <div key={group.join("-")} className={cn("flex gap-1", direction === "vertical" ? "flex-col" : "flex-row")}>
            {groupIndex > 0 && (
              <div
                className={cn(
                  "shrink-0 bg-[#151515]/10",
                  direction === "vertical" ? "mx-1 h-px" : "my-1 w-px",
                )}
              />
            )}
            {group.map((id) => {
              const tool = TOOLS.find((item) => item.id === id);
              if (!tool) return null;
              const Icon = ICONS[id];
              const active = (engine.space || engine.panning ? "hand" : engine.tool) === id;
              return (
                <Tooltip key={id}>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant={active ? "default" : "ghost"}
                      aria-label={tool.label}
                      aria-keyshortcuts={[tool.key, tool.digit, id === "draw" ? "X" : null].filter(Boolean).join(" ")}
                      aria-pressed={active}
                      className={size}
                      onClick={(event) => {
                        if (active && (id === "text" || ["draw","rect","diamond","ellipse","arrow","line"].includes(id))) onRepeat?.();
                        engine.setTool(id);
                        if (event.detail) event.currentTarget.blur();
                      }}
                    >
                      <Icon />
                      {hints && (
                        <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] leading-none opacity-45">
                          {tool.key}
                        </span>
                      )}
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side={direction === "vertical" ? "right" : "top"}>
                    {id === "frame" ? "页面与画框" : tool.label} · {tool.key}{id === "draw" ? " / X" : ""}{tool.digit ? " / " + tool.digit : ""}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        ))}
      </div>
      {!hints && <div className="my-1 w-px shrink-0 bg-black/15" />}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            size="icon"
            variant={engine.toolLocked ? "default" : "ghost"}
            aria-label="连续绘制"
            aria-keyshortcuts="Q"
            aria-pressed={engine.toolLocked}
            className={cn(size, "shrink-0")}
            onClick={(event) => {
              engine.toggleLock();
              if (event.detail) event.currentTarget.blur();
            }}
          >
            {engine.toolLocked ? <Lock /> : <LockOpen />}
            {hints && <span className="pointer-events-none absolute right-1 bottom-0.5 font-mono text-[9px] leading-none opacity-50">Q</span>}
          </Button>
        </TooltipTrigger>
        <TooltipContent side={direction === "vertical" ? "right" : "top"}>
          {engine.toolLocked ? "关闭连续绘制 · Q" : "开启连续绘制 · Q"}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

function HelpBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-0.5 text-[13px] font-medium text-[#151515]">{title}</h3>
      <p>{children}</p>
    </section>
  );
}

function DockRule() {
  return <span aria-hidden className="mx-0.5 h-5 w-px shrink-0 bg-[#151515]/10" />;
}

function IconTip({
  label,
  shortcut,
  children,
}: {
  label: string;
  shortcut?: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? ` · ${shortcut}` : ""}
      </TooltipContent>
    </Tooltip>
  );
}

function Swatch({
  label,
  color,
  active,
  onClick,
}: {
  label: string;
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        "flex h-11 min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 md:aspect-square md:h-auto md:rounded-lg md:p-[3px]",
        active
          ? "border-[#151515] bg-[#e0e0f0] shadow-[2px_2px_0_#151515] md:shadow-[1.5px_1.5px_0_#6667ab]"
          : "border-transparent bg-[#f1f1f5]/60 hover:bg-[#f1f1f5] md:bg-transparent",
      )}
    >
      <span className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgba(21,21,21,0.12)] md:size-full md:rounded-md" style={{ background: color }} />
      <span className="max-w-full truncate text-xs text-[#151515] md:sr-only">{label}</span>
    </button>
  );
}

function StrokePreview({ instrument }: { instrument: Instrument }) {
  const width =
    instrument === "marker" ? 5 : instrument === "brush" || instrument === "crayon" ? 3.4 : instrument === "pen" ? 1.8 : 1.2;
  const dashed = instrument === "crayon" || instrument === "charcoal";
  return (
    <svg viewBox="0 0 36 14" className="h-6 w-14" aria-hidden>
      {instrument === "charcoal" ? (
        <path
          d="M2 6 C 10 5, 16 8, 24 6 S 32 8, 34 6"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.45"
        />
      ) : null}
      <path
        d={
          instrument === "pencil" || instrument === "crayon"
            ? "M2 9 C 8 4, 12 12, 18 7 S 30 5, 34 8"
            : "M2 8 C 10 8, 14 5, 22 7 S 30 9, 34 6"
        }
        fill="none"
        stroke="currentColor"
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={dashed ? "2.2 1.4" : undefined}
        opacity={instrument === "marker" ? 0.72 : 1}
      />
    </svg>
  );
}

function ColorWell({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label title={label} className="relative flex h-11 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border border-transparent bg-[#f1f1f5]/60 px-1 md:aspect-square md:h-auto md:rounded-lg md:bg-transparent md:p-[3px]">
      <span className="sr-only">{label}</span>
      <input
        type="color"
        value={value}
        aria-label={label}
        onChange={(event) => onChange(event.target.value)}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
      <span className="size-6 rounded-full shadow-[inset_0_0_0_1px_rgba(21,21,21,0.15)] md:size-full md:rounded-md md:bg-[conic-gradient(#e05a4f,#e0b84f,#5fb87a,#4f8fe0,#9a6fe0,#e05a4f)]" style={{ background: undefined, backgroundColor: value }} />
      <span className="text-xs text-[#151515] md:sr-only">{label}</span>
    </label>
  );
}

function ShelfSlider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="mt-2 flex items-center gap-3 px-1 md:mt-1.5">
      <span className="w-8 shrink-0 text-[11px] tracking-[0.12em] text-[#6b6b74]">{label}</span>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={(next) => onChange(next[0] ?? value)}
        className="min-w-0 flex-1"
      />
    </label>
  );
}

const PAGE_EFFECTS: { id: PageEffect; label: string }[] = [
  { id: "glide", label: "左右" },
  { id: "fade", label: "叠化" },
  { id: "morph", label: "丝滑" },
];

function PresentDeck({ engine, onStop }: { engine: SketchEngine; onStop: () => void }) {
  const index = engine.presentationIndex;
  const total = engine.pages.length;
  const effect = engine.presentationEffect;
  const start = useRef<{ x: number; y: number } | null>(null);
  return (
    <div className="absolute inset-0 z-30"
      onTouchStart={e => {
        const touch = e.touches[0];
        start.current = e.touches.length === 1 && !(e.target as Element).closest("[data-deck-controls]")
          ? { x: touch.clientX, y: touch.clientY } : null;
      }}
      onTouchCancel={() => { start.current = null; }}
      onTouchEnd={e => {
        const origin = start.current;
        start.current = null;
        if (!origin || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - origin.x;
        const dy = e.changedTouches[0].clientY - origin.y;
        if (Math.abs(dx) >= 45 && Math.abs(dx) > 1.5 * Math.abs(dy)) engine.turnPage(dx < 0 ? 1 : -1);
      }}
    >
      <button
        type="button"
        aria-label="点按上一页"
        disabled={index <= 0}
        className="absolute inset-y-0 left-0 w-[18%] cursor-w-resize"
        onClick={() => engine.turnPage(-1)}
      />
      <button
        type="button"
        aria-label="点按下一页"
        disabled={index >= total - 1}
        className="absolute inset-y-0 right-0 w-[18%] cursor-e-resize"
        onClick={() => engine.turnPage(1)}
      />
      <div data-deck-controls className="absolute inset-x-0 bottom-3 flex justify-center px-3">
        <div className="flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full bg-[#1c1917]/88 px-1.5 py-1 text-sm text-[#f6f1e7] shadow-lg backdrop-blur-md">
          <button
            type="button"
            className="h-8 rounded-full px-3 hover:bg-white/10 disabled:opacity-30"
            disabled={index <= 0}
            onClick={() => engine.turnPage(-1)}
          >
            上一页
          </button>
          <span className="min-w-14 text-center text-xs tracking-[0.16em] text-[#f6f1e7]/70">
            {total ? `${index + 1} / ${total}` : "整张"}
          </span>
          <button
            type="button"
            className="h-8 rounded-full px-3 hover:bg-white/10 disabled:opacity-30"
            disabled={index >= total - 1}
            onClick={() => engine.turnPage(1)}
          >
            下一页
          </button>
          {PAGE_EFFECTS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={effect === item.id}
              title="仅对本次播放生效"
              disabled={total < 2}
              className={cn("h-8 rounded-full px-3 hover:bg-white/10 disabled:opacity-30", effect === item.id && "bg-white/15")}
              onClick={() => engine.setPageEffect(item.id)}
            >
              {item.label}
            </button>
          ))}
          <button type="button" className="h-8 rounded-full px-3 hover:bg-white/10" onClick={onStop}>
            退出
          </button>
        </div>
      </div>
    </div>
  );
}

function PagesPane({ engine }: { engine: SketchEngine }) {
  const [firstFrame, setFirstFrame] = useState<FrameId>("wide");
  const { pages, activePageId } = engine;
  const index = pages.findIndex((page) => page.id === activePageId);
  const active = pages[index];
  const frame = active?.frame ?? firstFrame;
  const full = pages.length >= MAX_PAGES;
  return (
    <div className="zj-pages-body">
      <button className="zj-pages-add" type="button" aria-label="加一页" disabled={full}
        onClick={() => engine.addPage(frame)}>
        <Plus size={15} aria-hidden />
        {full ? `已满 ${MAX_PAGES} 页` : "加一页"}
        {!full && <span>{frameById(frame).label}</span>}
      </button>

      {active && (
        <div className="zj-pages-nav">
          <button type="button" disabled={pages.length < 2} onClick={() => engine.stepPage(-1)}>上一页</button>
          <select aria-label="切换页面" value={active.id} onChange={(event) => engine.focusPage(event.target.value)}>
            {pages.map((page, i) => (
              <option key={page.id} value={page.id}>{i + 1} / {pages.length}</option>
            ))}
          </select>
          <button type="button" disabled={pages.length < 2} onClick={() => engine.stepPage(1)}>下一页</button>
        </div>
      )}

      <div className="zj-pages-group" role="group" aria-label={active ? "改这页" : "新页比例"}>
        <div className="zj-pages-title">
          <span>{active ? "改这页" : "新页比例"}</span>
          {active && <span>第 {index + 1} 页</span>}
        </div>
        <div className="zj-pages-ratios">
          {FRAMES.filter((item) => isPageFrame(item.id)).map((item) => {
            const ratio = item.width / item.height;
            return (
              <button key={item.id} type="button" aria-pressed={item.id === frame}
                title={active ? `将当前页改为 ${item.label}` : `选择新页比例 ${item.label}`}
                onClick={() => {
                  if (active) engine.setActiveFrame(item.id);
                  else setFirstFrame(item.id);
                }}>
                <span aria-hidden style={{ width: Math.min(17, 17 * ratio), height: Math.min(17, 17 / ratio) }} />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {active && (
        <>
          <div className="zj-pages-group" role="group" aria-label="每排页数">
            <span className="zj-pages-title">每排页数</span>
            <div className="zj-pages-columns">
              {[1, 2, 3, 4, 5, 6].map((count) => (
                <button key={count} type="button" aria-pressed={engine.columns === count}
                  onClick={() => engine.setColumns(count)}>
                  {count}
                </button>
              ))}
            </div>
          </div>
          <div className="zj-pages-actions">
            <button type="button" onClick={() => engine.showAllPages()}>看全部</button>
            <button type="button" disabled={pages.every((page) => page.frame === active.frame)}
              title="把所有页面改为当前页的比例" onClick={() => engine.unifyFrames()}>统一大小</button>
            <button type="button" onClick={() => engine.clearPages()}>不分页</button>
            <button type="button" onClick={() => engine.removeActivePage()}>删除本页</button>
          </div>
        </>
      )}
    </div>
  );
}

function toHex(color: string) {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : "#151515";
}

function PanelLabel({ children }: { children: ReactNode }) {
  return <div className="mt-3 mb-1.5 hidden px-0.5 text-xs text-[#6b6b74] first:mt-0.5 md:block">{children}</div>;
}

function PanelIcon({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconTip label={label}>
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="grid size-9 place-items-center rounded-lg bg-[#f1f1f5] text-[#151515] hover:bg-[#e0e0f0] [&_svg]:size-4"
      >
        {children}
      </button>
    </IconTip>
  );
}
