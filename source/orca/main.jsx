import React from "react";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Studio } from "@/components/editor/studio";
import { SketchEngine } from "@/lib/editor/engine";
import { setOpenLink } from "@/lib/editor/web";
import { setSaveFile } from "@/lib/editor/download";
import { mergeFiles, readFile, serialize, signature } from "./album.mjs";

const host = window.orca;
setOpenLink(url => host?.shell ? host.shell.openExternal(url) : false);
const root = createRoot(document.getElementById("root"));
let generation = 0;
const notice = document.createElement("div");
notice.setAttribute("role", "status");
notice.style.cssText = "position:fixed;bottom:16px;right:16px;z-index:1000;padding:9px 14px;border:1px solid #ded9cc;border-radius:12px;color:#483c25;background:#fff8e5;font:13px system-ui;box-shadow:0 3px 16px #0001;max-width:85vw";
document.body.append(notice);
function status(message) {
  notice.hidden = !message;
  notice.textContent = message;
}
status("");

// Orca's file chooser needs a fresh user gesture, even after rendering a large PNG.
setSaveFile(async (blob, filename) => {
  const data = await blob.arrayBuffer();
  const dialog = document.createElement("dialog");
  dialog.style.cssText = "margin:auto;padding:20px;border:1px solid #ddd;border-radius:16px;color:#282630;background:white;font:14px system-ui;box-shadow:0 8px 45px #0002";
  const label = document.createElement("p");
  label.textContent = filename;
  dialog.append(label);
  function action(name, handler) {
    const button = document.createElement("button");
    button.style.cssText = "margin:16px 8px 0 0;padding:7px 16px;background:#eeedf6;color:#353155;border-radius:9px;cursor:pointer";
    button.textContent = name;
    button.onclick = handler;
    dialog.append(button);
  }
  action("选择导出位置…", async () => {
    try {
      await host.files.saveAs({ data, suggestedName: filename, mimeType: blob.type.split(";")[0] });
      dialog.close();
    } catch { label.textContent = "导出失败，请稍后重试或换一个较小的文件。"; }
  });
  action("取消", () => dialog.close());
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
});

function fail() {
  generation++;
  status("");
  root.render(<div role="alert" style={{padding:"12vh 8vw", color:"#35314b", background:"#fff", height:"100vh"}}>
    <h1 style={{fontSize:22, marginBottom:12}}>无法打开这份纸间画布</h1>
    <p>请检查文件格式和版本，或在 Orca 中用文本编辑器查看原文。纸间没有改写它。</p>
  </div>);
}

async function start() {
  const api = host.document;
  const doc = await api.session({ debounceMs: 250, merge: mergeFiles });
  let timer;
  let latest = -Infinity;
  // Discrete drawing actions reach Orca immediately. Coalesce fast typing
  // without relying on a timer that may vanish on a tab switch.
  async function submit(key) {
    clearTimeout(timer);
    if (key !== generation) return;
    latest = performance.now();
    try {
      await doc.flush();
      if (generation === key && !doc.readOnly) status("");
    } catch {
      if (generation === key) status("Orca 未接收改动。请先导出原稿，检查文件大小和写入权限。");
    }
  }
  window.addEventListener("blur", () => { void submit(generation); });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void submit(generation);
  });
  function mount(text) {
    clearTimeout(timer);
    const key = ++generation;
    const album = readFile(text);
    const saved = api.getViewState?.();
    const active = album.sketches.find(item => item.id === album.activeId);
    if (saved?.id === active.id && [saved.x,saved.y,saved.zoom].every(Number.isFinite) && saved.zoom > 0) {
      active.view = { x: saved.x, y: saved.y, zoom: saved.zoom };
    }
    let previous = signature(album);
    let lastView = "";
    const engine = new SketchEngine({
      album,
      write(next) {
        if (doc.readOnly || generation !== key) return;
        const current = signature(next);
        if (current === previous) return;
        doc.change(serialize(next));
        previous = current;
        clearTimeout(timer);
        const wait = 180 - (performance.now() - latest);
        if (wait <= 0) void submit(key);
        else timer = setTimeout(() => submit(key), wait);
      }
    });
    engine.subscribe(() => {
      if (key !== generation || !engine.width || !api.setViewState) return;
      const state = { id: engine.activeId, ...engine.view };
      const json = JSON.stringify(state);
      if (lastView !== json) {
        lastView = json;
        api.setViewState(state);
      }
    });
    status(doc.readOnly ? "只读画布 · 无法修改" : "");
    root.render(<TooltipProvider key={key} delayDuration={350}>
      <div inert={doc.readOnly} style={{height:"100%"}}>
        <Studio providedEngine={engine}/>
      </div>
    </TooltipProvider>);
  }
  function replace(text) {
    try { mount(text); } catch { fail(); }
  }
  doc.onReplace(replace);
  replace(doc.value);
}
start().catch(fail);
