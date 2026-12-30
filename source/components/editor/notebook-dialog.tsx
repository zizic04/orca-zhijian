"use client";

import { useState } from "react";
import { Check, Download, Eye } from "lucide-react";
import { NotebookPreview } from "./notebook-preview";
import "./notebook.css";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { SketchEngine } from "@/lib/editor/engine";
import {
  exportNotebook,
  isNotebookKind,
  NOTEBOOK_KINDS,
  type NotebookFormat,
  type NotebookKind,
} from "@/lib/editor/notebook";


const PREF_KEY = "zhijian.notebook";

const FORMATS: { id: NotebookFormat; label: string; note: string }[] = [
  { id: "html", label: "网页", note: "翻页阅读" },
  { id: "png", label: "长图", note: "PNG 图片" },
  { id: "both", label: "都要", note: "网页和长图" },
];

function readPref(): { kind: NotebookKind; format: NotebookFormat } {
  const fallback = { kind: "coil-top" as NotebookKind, format: "html" as NotebookFormat };
  try {
    if (typeof localStorage === "undefined") return fallback;
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? "{}") as Record<string, unknown>;
    return {
      kind: isNotebookKind(raw.kind) ? raw.kind : fallback.kind,
      format: FORMATS.some((item) => item.id === raw.format) ? (raw.format as NotebookFormat) : fallback.format,
    };
  } catch {
    return fallback;
  }
}

export function NotebookDialog({
  engine,
  open,
  onOpenChange,
}: {
  engine: SketchEngine;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pref, setPref] = useState(readPref);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const pageCount = Math.max(1, engine.pages.length);

  const choose = (patch: Partial<typeof pref>) => {
    const next = { ...pref, ...patch };
    setPref(next);
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(next));
    } catch {
      // private mode: keep the choice for this visit only
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => {
      if (!next) setPreview(false);
      onOpenChange(next);
    }}>
      <DialogContent
        className={preview ? "zj-notebook-reader" : "zj-notebook-settings"}
        showCloseButton={!preview}
        onEscapeKeyDown={event => {
          if (!preview) return;
          event.preventDefault();
          setPreview(false);
        }}
      >
        {preview ? <NotebookPreview engine={engine} kind={pref.kind}
          onKindChange={kind => choose({kind})} onBack={() => setPreview(false)} /> : <>
        <DialogHeader>
          <DialogTitle>导出笔记本</DialogTitle>
          <DialogDescription>
            共 {pageCount} 页 · 导出的文件拖回纸间可继续编辑。
          </DialogDescription>
        </DialogHeader>

        <div>
          <h3>装订方式</h3>
          <div className="zj-binding-choices" role="radiogroup" aria-label="笔记本类型">
            {NOTEBOOK_KINDS.map(kind => (
              <button key={kind.id} type="button" role="radio" aria-checked={pref.kind === kind.id}
                onClick={() => choose({ kind: kind.id })} title={kind.note}>
                <KindIcon kind={kind.id} />
                <span>{kind.label}</span>
                {pref.kind === kind.id && <Check size={15} aria-hidden />}
              </button>
            ))}
          </div>
        </div>

        <div>
          <h3>导出格式</h3>
          <div className="zj-format-choices" role="radiogroup" aria-label="格式">
            {FORMATS.map(format => (
              <button key={format.id} type="button" role="radio" aria-checked={pref.format === format.id}
                onClick={() => choose({ format: format.id })}>
                <span>{format.label}</span>
                <small>{format.note}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="zj-notebook-footer">
          <Button type="button" variant="secondary" onClick={() => setPreview(true)}>
            <Eye />预览笔记本
          </Button>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onOpenChange(false);
              void exportNotebook(engine, pref.kind, pref.format).finally(() => setBusy(false));
            }}
          >
            <Download />导出
          </Button>
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}

/** Illustrate the opening direction and materials at thumbnail size. */
function KindIcon({ kind }: { kind: NotebookKind }) {
  if (kind === "book") return (
    <svg className="zj-binding-sample" viewBox="0 0 100 86" aria-hidden>
      <path fill="#505878" d="M6 17H94V74H55Q50 77 45 74H6Z" />
      <path fill="#cdc8b7" d="M9 15H91V71Q69 68 50 73Q32 68 9 71Z"/>
      {[1, -1].map(k => (
        <g key={k} transform={k === 1 ? undefined : "translate(100) scale(-1 1)"}>
          <path fill="#fffdf6" stroke="#dfdbcf" strokeWidth=".7" d="M11 14Q33 10 50 17V71Q33 64 11 68Z"/>
          <path fill="#ece9df" d="M50 17L46 15.5V69.5L50 71Z"/>
          <path fill="#d7d1c6" d="M50 17H49V71H50Z"/>
        </g>
      ))}
      <path d="M30 30Q31 37 37 38Q31 39 30 46Q29 39 23 38Q29 37 30 30M20 53H40V54H20Z" fill="#c3a46d" />
      {[27,34,41,48,55].map(y => <path key={y} d="M57 0Q70 -3 83 -2" transform={"translate(0 "+y+")"} stroke="#d3d0c7" fill="none"/>)}
      <path fill="#bd705a" d="M71 13L78 13V33L74.5 30L71 33Z" />
    </svg>
  );
  const side = kind === "coil-left" || kind === "binder";
  const binder = kind === "binder";
  const cover = binder ? "#829aad" : side ? "#b5876f" : kind === "pad" ? "#749186" : "#bf9e68";
  return (
    <svg className="zj-binding-sample" viewBox="0 0 100 86" aria-hidden>
      <rect x={binder ? 17 : 23} y="10" width={binder ? 63 : 55} height="69" rx="3" fill={cover}/>
      <rect x="24" y="12" width="52" height="65" rx="2" fill="#dad6c9" />
      <rect x="24" y="10" width="52" height="65" rx="2" fill="#f3efe5" />
      <rect x="24" y="9" width="52" height="64" rx="2" fill="#fffdf7" stroke="#dfdbce" strokeWidth=".7"/>
      <path d="M0 26H17" transform={side ? "translate(37)" : "translate(30)"} stroke={cover} strokeWidth="2"/>
      {[34,41,48,55,62].map(y => <path key={y} d={side ? "M37 0H69" : "M30 0H69"}
        transform={"translate(0 "+y+")"} stroke="#dad7ce" />)}
      {kind === "pad" ? <>
        <rect x="23" y="8" width="54" height="11" rx="1.5" fill={cover}/>
        <path d="M24 10H76" stroke="#9cb3a6" />
        <path d="M24 20H76" stroke="#d0cabb" />
      </> : binder ? [20,41,62].map(y => (
        <g key={y} transform={"translate(0 "+y+")"}>
          <circle cx="31" r="3" fill="#727685" />
          <path d="M18 2C8 0 19 -7 31 0" fill="none" stroke="#818795" strokeWidth="4" strokeLinecap="round"/>
          <path d="M18 1C8 -1 19 -8 31 -1" fill="none" stroke="#e3e5ec" strokeWidth="2"/>
        </g>
      )) : <g transform={side ? "translate(24 13) matrix(0 1 1 0 0 0)" : "translate(30 9)"}>
        {Array.from({length: side ? 8 : 6}, (_,i) => (
          <g key={i} transform={"translate("+i*8+")"}>
            <circle cy="5" r="1.9" fill="#807260"/>
            <path d="M0 5C-3 -4 2 -8 3 -1" fill="none" stroke="#8a704d" strokeWidth="2.4" strokeLinecap="round"/>
            <path d="M0 4C-3 -3 2 -8 3 -1" fill="none" stroke="#e1c69a" strokeWidth="1.1"/>
          </g>
        ))}
      </g>}
    </svg>
  );
}
