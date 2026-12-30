"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { isDarkSheet } from "@/lib/editor/palette";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  NOTEBOOK_KINDS, notebookTitle, paintNotebookPreview, prepareNotebookPreview, isNotebookKind,
  type Notebook, type NotebookKind,
} from "@/lib/editor/notebook";
import type { SketchEngine } from "@/lib/editor/engine";

type Props = {
  engine: SketchEngine;
  kind: NotebookKind;
  onKindChange: (kind: NotebookKind) => void;
  onBack: () => void;
};

export function NotebookPreview({ engine, kind, onKindChange, onBack }: Props) {
  const [book, setBook] = useState<Notebook | null>(null);
  const [message, setMessage] = useState("正在准备预览…");
  const [zoomWidth, setZoomWidth] = useState(0);
  const [turn, setTurn] = useState(0);
  const backButton = useRef<HTMLButtonElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const leaf = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ turn: number; kind: NotebookKind } | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const total = book?.pages.length ?? 0;
  const bound = kind === "book";
  const max = Math.max(0, bound ? Math.floor(total / 2) : total - 1);
  const first = bound ? Math.max(1, turn * 2) : turn + 1;
  const end = bound ? Math.min(total, turn * 2 + 1) : first;
  const label = end > first ? first + "–" + end : String(first);
  const go = (by: number) => {
    if (turn + by <= 0 || turn + by >= max) stage.current?.focus({ preventScroll: true });
    setTurn(n => Math.min(max, Math.max(0, n + by)));
  };

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el || !zoomWidth) return;
    el.scrollTop = 0;
    el.scrollLeft = bound && turn === 0 ? el.scrollWidth - el.clientWidth : 0;
  }, [zoomWidth, bound, turn]);

  useEffect(() => {
    let stopped = false;
    void prepareNotebookPreview(engine).then(data => {
      if (stopped) return;
      setBook(data);
      setMessage(data ? "" : "还没有内容。先画一笔或添加一页，再来预览。");
    }).catch(() => {
      if (!stopped) setMessage("无法载入笔记本，请返回设置后重试。");
    });
    return () => { stopped = true; };
  }, [engine]);

  useLayoutEffect(() => {
    const canvas = sheet.current;
    const overlay = leaf.current;
    if (!canvas || !overlay || !book) return;
    const previous = last.current;
    const flip = !zoomWidth && previous && previous.kind === kind && previous.turn !== turn &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const back = previous && previous.turn > turn;
    function copyPage(from: HTMLCanvasElement, to: HTMLCanvasElement) {
      to.width = from.width;
      to.height = from.height;
      to.getContext("2d")?.drawImage(from, 0, 0);
    }
    if (flip) copyPage(canvas, overlay);
    try {
      paintNotebookPreview(canvas, engine, book, kind, turn);
      setMessage("");
    } catch {
      setMessage("无法绘制这一页。请返回设置后重试。");
      return;
    }
    last.current = { turn, kind };
    if (!flip) return;
    const top = kind === "coil-top" || kind === "pad";
    const rotate = top ? "rotateX(86deg)" : back ? "rotateY(86deg)" : "rotateY(-86deg)";
    overlay.style.transformOrigin = bound ? "50% 50%" : top ? "50% 0" : "0 50%";
    overlay.style.clipPath = bound ? (back ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)") : "none";
    // A reverse turn unfolds the destination sheet over the current one.
    const reverse = back && !bound;
    if (reverse) {
      const old = document.createElement("canvas");
      copyPage(overlay, old);
      copyPage(canvas, overlay);
      copyPage(old, canvas);
    }
    const animation = overlay.animate([
      { opacity: 1, transform: "perspective(1600px) rotateX(0) rotateY(0)" },
      { opacity: 0.25, transform: "perspective(1600px) " + rotate },
    ], { duration: 285, direction: reverse ? "reverse" : "normal", easing: "ease-in-out", fill: "both" });
    const finish = () => {
      if (animation.playState === "idle") return;
      if (reverse) copyPage(overlay, canvas);
      animation.cancel();
    };
    animation.onfinish = finish;
    return () => { animation.onfinish = null; finish(); };
  }, [engine, book, kind, turn, bound, zoomWidth]);

  return (
    <section className="zj-reader" data-dark={isDarkSheet(engine.sheet)} onKeyDown={event => {
      if (event.target instanceof HTMLSelectElement || event.metaKey || event.altKey || event.ctrlKey) return;
      if (event.key === "ArrowRight" || event.key === "PageDown") go(1);
      else if (event.key === "ArrowLeft" || event.key === "PageUp") go(-1);
      else if (event.key === "Home") setTurn(0);
      else if (event.key === "End") setTurn(max);
      else return;
      event.preventDefault();
      event.stopPropagation();
    }}>
      <div className="zj-reader-top">
        <button type="button" ref={backButton} autoFocus onClick={onBack}><ArrowLeft size={16}/>返回设置</button>
        <DialogTitle className="zj-reader-title">{notebookTitle(engine)}</DialogTitle>
        <select aria-label="装订样式" value={kind} onChange={event => {
          const next = event.target.value;
          if (!isNotebookKind(next)) return;
          setZoomWidth(0);
          setTurn(next === "book" ? Math.floor(first / 2) : first - 1);
          onKindChange(next);
          backButton.current?.focus({ preventScroll: true });
        }}>
          {NOTEBOOK_KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      </div>
      <DialogDescription className="sr-only">用左右方向键或点击上一页、下一页翻阅。按 Esc 返回装订设置。</DialogDescription>
      <div className="zj-reader-stage" ref={stage} tabIndex={-1} data-zoom={!!zoomWidth}
        onPointerDown={event => {
          if (zoomWidth || event.button !== 0 || !event.isPrimary) return;
          event.currentTarget.focus({ preventScroll: true });
          start.current = { x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={event => {
          if (zoomWidth || !event.isPrimary || !start.current) return;
          const dx = event.clientX - start.current.x, dy = event.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= 36) go(dx < 0 ? 1 : -1);
          else if (Math.hypot(dx, dy) < 6) {
            const box = event.currentTarget.getBoundingClientRect();
            go(event.clientX < box.left + box.width / 2 ? -1 : 1);
          }
        }}
        onPointerCancel={() => { start.current = null; }}>
        {message && <p role="status">{message}</p>}
        <canvas ref={sheet} style={zoomWidth ? {width: zoomWidth} : undefined} hidden={!!message} aria-label="笔记本预览"/>
        <canvas ref={leaf} hidden={!!message} aria-hidden="true"/>
      </div>
      <div className="zj-reader-bottom">
        <button type="button" aria-label="上一页" disabled={!turn} onClick={()=>go(-1)}><ChevronLeft size={18}/></button>
        <span aria-live="polite">{total ? label + " / " + total : "—"}</span>
        <button type="button" aria-label="下一页" disabled={turn >= max} onClick={()=>go(1)}><ChevronRight size={18}/></button>
        <button type="button" className="zj-reader-zoom" aria-label={zoomWidth ? "适应窗口" : "放大阅读"}
          title={zoomWidth ? "适应窗口" : "放大阅读"} disabled={!!message}
          onClick={() => setZoomWidth(zoomWidth ? 0 : Math.ceil((sheet.current?.clientWidth ?? 0) * 2.2))}>
          {zoomWidth ? <ZoomOut size={17}/> : <ZoomIn size={17}/>}
        </button>
      </div>
    </section>
  );
}
