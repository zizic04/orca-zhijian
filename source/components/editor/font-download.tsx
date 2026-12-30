"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDownToLine, FolderOpen, X } from "lucide-react";
import { TEXT_FONTS } from "@/lib/editor/palette";
import { packInfo, packURL } from "@/lib/editor/font-cache";
import { fontReady, fontsRegistered, installFont, needsPack, restoreFont, scanFonts } from "@/lib/editor/fontfaces";
import { openLink } from "@/lib/editor/web";
import type { SketchEngine } from "@/lib/editor/engine";
import type { TextFont } from "@/lib/editor/types";

type Choice = { engine: SketchEngine; id: TextFont; applyTo?: string };
const selection = (engine: SketchEngine) => JSON.stringify(engine.selected().map(el => el.id));
const nameOf = (id: TextFont) => TEXT_FONTS.find(font => font.id === id)?.label ?? id;

export function chooseFont(engine: SketchEngine, id: TextFont) {
  if (fontReady(id)) return engine.setTextFont(id);
  const applyTo = selection(engine);
  void restoreFont(id).then(ready => {
    if (selection(engine) !== applyTo) return;
    if (ready) engine.setTextFont(id);
    else window.dispatchEvent(new CustomEvent<Choice>("zj-font-choice", {detail: {engine, id, applyTo}}));
  });
}

export function FontDownloads({engine, hidden}: {engine: SketchEngine; hidden: boolean}) {
  const [choice, setChoice] = useState<Choice>();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const show = (e: Event) => {
      const next = (e as CustomEvent<Choice>).detail;
      if (next.engine === engine) setChoice(next);
    };
    const refresh = () => { void scanFonts().then(() => engine.poke()); };
    void fontsRegistered().then(() => setChecked(true));
    window.addEventListener("focus", refresh);
    window.addEventListener("zj-font-choice", show);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("zj-font-choice", show);
    };
  }, [engine]);
  useEffect(() => {
    setError("");
    setMessage("");
    if (choice && !dialog.current?.open) dialog.current?.showModal();
  }, [choice]);

  const missing = new Set<TextFont>();
  if (checked && !hidden) for (const el of engine.elements) {
    if (el.type === "text" && needsPack(el.font)) missing.add(el.font);
  }
  const first = missing.values().next().value;
  const id = choice?.id;
  const info = id && packInfo(id);

  async function download(font: TextFont) {
    setError("");
    const opened = await openLink(packURL(font));
    setMessage(opened ? "下载完成后，选择下方的「导入字体包」。" : "浏览器未打开。可以重试，或直接导入已有的字体包。");
  }
  async function accept(file?: File) {
    if (!choice || !file || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await installFont(choice.id, file);
      if (choice.applyTo === selection(engine)) engine.setTextFont(choice.id);
      dialog.current?.close();
      engine.showToast(nameOf(choice.id) + "已导入，可离线使用");
    } catch (e) {
      setError(e instanceof Error && /[\u4e00-\u9fff]/.test(e.message) ? e.message : "导入失败，请重新下载对应的字体包。");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <style>{`
      .zjf-prompt,.zjf-alert {color:#302e40; background:white; border:1px solid #e2e1eb; box-shadow:0 8px 32px #2420471b; font:14px/1.6 system-ui,sans-serif}
      .zjf-alert {position:absolute; left:50%; transform:translateX(-50%); bottom:68px; z-index:40; max-width:90%; padding:8px 15px; border-radius:24px; cursor:pointer; color:#49408e}
      .zjf-prompt {width:min(380px,94vw); max-height:92dvh; margin:auto; padding:22px; border-radius:18px; text-align:left; overflow-y:auto; touch-action:pan-y}
      .zjf-prompt::backdrop {background:#25203938}
      .zjf-prompt h2 {font-size:19px; font-weight:650; margin-bottom:10px}
      .zjf-prompt p {font-size:13px; color:#626073; margin:8px 0 12px}
      .zjf-prompt button {display:flex; gap:8px; align-items:center; justify-content:center; border-radius:10px; cursor:pointer; font-weight:550}
      .zjf-prompt button:hover,.zjf-alert:hover {filter:brightness(.95)}
      .zjf-prompt button:focus-visible,.zjf-alert:focus-visible {outline:2px solid #6b61c4; outline-offset:2px}
      .zjf-prompt button:disabled {cursor:wait; opacity:.6}
      .zjf-prompt .zjf-action {width:100%; background:#f1efff; color:#5145a6; padding:10px; margin-top:9px}
      .zjf-prompt .zjf-import {background:#6052ba;color:#fff}
      .zjf-prompt .zjf-close {float:right; padding:6px; color:#646071}
      .zjf-prompt small {font-size:12px; font-weight:400; opacity:.86}
      .zjf-prompt [role=alert] {color:#b73629}
    `}</style>
    {first && <button type="button" className="zjf-alert" onClick={() => setChoice({engine, id:first})}>
      暂用系统字体 · 补装{nameOf(first)}{missing.size > 1 ? "等 " + missing.size + " 款" : ""}
    </button>}
    {id && info && <dialog ref={dialog} aria-labelledby="zjf-heading" className="zjf-prompt"
      onCancel={event => { if (busy) event.preventDefault(); }} onClose={() => setChoice(undefined)}
      onDragOver={event => { event.preventDefault(); event.stopPropagation(); }}
      onDrop={event => { event.preventDefault(); event.stopPropagation(); void accept(event.dataTransfer.files[0]); }}>
      <button type="button" aria-label="关闭字体窗口" className="zjf-close" disabled={busy} onClick={() => dialog.current?.close()}><X size={18}/></button>
      <h2 id="zjf-heading">添加「{nameOf(id)}」</h2>
      <p>在浏览器中下载字体包，再将 <strong>{id}.zjfont</strong> 拖到这里，或选择文件导入。这台设备只需导入一次，之后可以离线使用。</p>
      <button type="button" className="zjf-action" disabled={busy} onClick={() => void download(id)}>
        <ArrowDownToLine size={16}/>下载{nameOf(id)} <small>GitHub · {(info.size / 1048576).toFixed(2)} MiB</small>
      </button>
      <button type="button" className="zjf-action zjf-import" disabled={busy} onClick={() => input.current?.click()}>
        <FolderOpen size={16}/>{busy ? "正在校验…" : "导入字体包"}
      </button>
      <input ref={input} hidden type="file" accept=".zjfont" onChange={e => {
        void accept(e.currentTarget.files?.[0]);
        e.currentTarget.value = "";
      }}/>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>}
  </>;
}
