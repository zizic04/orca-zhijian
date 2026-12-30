"use client";

import { chooseFont } from "./font-download";
import { needsPack } from "@/lib/editor/fontfaces";

import { useState, type ReactNode } from "react";
import { AlignLeft, AlignCenter, AlignRight, ArrowUpRight, Link2, Link2Off, Globe, Eraser, Scissors } from "lucide-react";
import type { SketchEngine } from "@/lib/editor/engine";
import { maxCornerRadius } from "@/lib/editor/geometry";
import { fontFamilyCss } from "@/lib/editor/font";
import { TEXT_FONTS, FILLS, INKS, INSTRUMENTS, paletteById } from "@/lib/editor/palette";
import type { SceneElement, Instrument } from "@/lib/editor/types";
import { openLink, safeWebUrl } from "@/lib/editor/web";
import "./properties.css";

type PanelProps = { engine: SketchEngine; selected: SceneElement[] };

function Choice({ name, active, select, children }: {
  name: string; active: boolean; select: () => void; children: ReactNode;
}) {
  return <button type="button" className="zj-choice" title={name} aria-label={name}
    aria-pressed={active} onClick={select}>{children}</button>;
}

function Adjust({ engine, label, value, min, max, step = 1, change, unit = "" }: {
  engine: SketchEngine; label: string; value: number; min: number; max: number;
  step?: number; change: (v: number) => void; unit?: string;
}) {
  const [input, setInput] = useState<string | null>(null);
  const num = Math.max(min, Math.min(max, Number(value.toFixed(2))));
  return <div className="zj-adjust">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} value={num} step={step}
      onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        engine.beginStyleDrag();
      }}
      onLostPointerCapture={() => engine.endStyleDrag()}
      onBlur={() => engine.endStyleDrag()}
      onChange={e => change(e.currentTarget.valueAsNumber)} />
    <label>
      <input type="number" aria-label={label+"数值"} value={input ?? num} min={min} max={max} step={step}
        onFocus={e => e.target.select()}
        onChange={e => setInput(e.target.value)}
        onBlur={() => {
          if (input && Number.isFinite(Number(input))) change(Math.min(max, Math.max(min, Number(input))));
          setInput(null);
        }}
        onKeyDown={e => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") { setInput(null); e.currentTarget.value = String(num); }
        }} />
      {unit}
    </label>
  </div>;
}

const tints = ["transparent", "#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99", "#d0bfff"];
const names = ["透明", "桃粉", "浅绿", "天蓝", "浅黄", "浅紫"];

function Colors({engine, background = false, text = false}: {engine: SketchEngine; background?: boolean; text?: boolean}) {
  const {style} = engine;
  const inks = paletteById(engine.paletteId)?.inks ?? INKS;
  const colors = background ? tints.map((value,i) => ({value, name:names[i]})) : inks;
  const [more, setMore] = useState(false);
  const active = background ? style.fillStyle === "none" ? "transparent" : style.fill : style.stroke;
  const change = (value: string) => engine.applyStyle(background
    ? {fill: value, fillStyle: value === "transparent" ? "none" : style.fillStyle === "none" ? "solid" : style.fillStyle}
    : {stroke: value});
  const title = background ? "背景" : text ? "文字颜色" : "描边";
  return <section><h3 className="zj-color-heading">{title}
      {(background || inks.length > 6) && <button type="button" aria-expanded={more} onClick={()=>setMore(!more)}>
        {more ? "收起" : "更多颜色"}</button>}
    </h3>
    <div className="zj-colors">
      {(more ? background ? [...colors, ...inks] : colors : colors.slice(0,6)).map(({name, value})=><button key={value+name} type="button" aria-label={title+" · "+name} title={name}
        aria-pressed={value === active.toLowerCase()} onClick={()=>change(value)}
        style={{backgroundColor:value}} className={value === "transparent" ? "zj-empty" : undefined}/>)}
      <label title={"自定义"+title}>
        <input type="color" aria-label={"自定义"+title} value={/^#[0-9a-f]{6}$/i.test(active) ? active : "#6667ab"}
          onChange={e=>change(e.target.value)}/>
      </label>
    </div>
  </section>;
}

function Shapes({engine, selected}: PanelProps) {
  const {style} = engine;
  const shapes = selected.filter(el=>["rect","ellipse","diamond"].includes(el.type));
  const fill = selected.length ? shapes.length > 0 : !["arrow","line"].includes(engine.tool);
  const corners = shapes.filter(el=>el.type !== "ellipse");
  const radius = selected.length ? corners.length > 0 : ["rect","diamond"].includes(engine.tool);
  const max = corners.length ? Math.floor(Math.min(...corners.map(maxCornerRadius))) : 160;
  return <>
    <Colors engine={engine}/>
    {fill && <>
      <Colors engine={engine} background/>
      <div className="zj-row zj-patterns">
        {FILLS.map(f=><Choice key={f.id} name={f.label} active={style.fillStyle === f.id}
          select={()=>engine.applyStyle({fillStyle:f.id, ...(f.id!=="none" && style.fill==="transparent" ? {fill:"#d0bfff"} : {})})}>{f.label}</Choice>)}
      </div>
      {style.fillStyle !== "none" && style.fillStyle !== "solid" && <Adjust engine={engine} label="间隙"
        min={3} max={48} value={style.fillGap} change={fillGap=>engine.applyStyle({fillGap})}/>}
    </>}
    <section>
      <h3>描边宽度</h3>
      <div className="zj-row">
        {[1,2,4,7].map((n,i)=><Choice key={n} name={["细线","中线","粗线","特粗"][i]} active={style.strokeWidth===n}
          select={()=>engine.applyStyle({strokeWidth:n})}><svg viewBox="0 0 32 16"><path d="M5 8H27" strokeWidth={n}/></svg></Choice>)}
      </div>
      <Adjust engine={engine} label="粗细" value={style.strokeWidth} min={0.6} max={18} step={0.1}
        change={strokeWidth=>engine.applyStyle({strokeWidth})}/>
    </section>
    <section><h3>边框样式</h3><div className="zj-row">
      {(["solid","dashed","dotted"] as const).map((v,i)=><Choice key={v} name={["实线","虚线","点线"][i]}
        active={(style.strokeStyle ?? "solid") === v} select={()=>engine.applyStyle({strokeStyle:v})}>
        <svg viewBox="0 0 36 16"><path d="M3 8H33" strokeWidth="2" strokeDasharray={["none","6 5","0.1 5"][i]}/></svg>
      </Choice>)}
    </div></section>
    <section><h3 className="zj-color-heading">线条风格
      <select aria-label="画笔预设" value={style.instrument}
        onChange={e=>engine.applyStyle({instrument:e.target.value as Instrument})}>
        {Object.entries(INSTRUMENTS).map(([id,preset])=><option key={id} value={id}>{preset.label}</option>)}
      </select>
    </h3><div className="zj-row">
      {[0,1.85,3.2].map((n,i)=><Choice key={n} name={["规整","手绘","粗犷"][i]}
        active={i === (style.roughness === 0 ? 0 : style.roughness<2.5 ? 1 : 2)}
        select={()=>engine.applyStyle({roughness:n})}>
        <svg viewBox="0 0 36 20"><path strokeWidth="1.8" d={["M3 16L14 5L20 14L33 4","M3 16Q16 1 15 7T21 12L33 4","M4 17Q17 0 15 9T21 12Q28 5 32 4M3 15Q20 0 16 8T21 14L34 5"][i]}/></svg>
      </Choice>)}
    </div></section>
    {radius && <section>
      <h3>边角</h3><div className="zj-row">
        {[0,Math.min(16,max),max].map((n,i)=><Choice key={i} name={["直角","柔和圆角","最大圆角"][i]}
          active={i===(style.cornerRadius ? style.cornerRadius>=max ? 2 : 1 : 0)}
          select={()=>engine.applyStyle({cornerRadius:n})}>
          <svg viewBox="0 0 32 20"><rect x="5" y="3" width="22" height="14" strokeWidth="1.6" rx={[0,4,7][i]}/></svg>
        </Choice>)}
      </div>
      <Adjust engine={engine} label="圆角" value={style.cornerRadius ?? 0} min={0} max={max}
        change={cornerRadius=>engine.applyStyle({cornerRadius})}/>
    </section>}
  </>;
}

function TypeSettings({engine, selected}: PanelProps) {
  const text = selected.find(el=>el.type==="text");
  const font = text?.font ?? engine.style.textFont;
  const size = text?.fontSize ?? engine.style.fontSize ?? 32;
  const align = text?.textAlign ?? engine.style.textAlign ?? "left";
  const quick = ["hand","marker","kai","hei"];
  return <>
    <Colors engine={engine} text/>
    <section><h3>字体</h3><div className="zj-row">
      {quick.map(id=>TEXT_FONTS.find(f=>f.id===id)!).map(f=><Choice key={f.id} name={f.label} active={font===f.id}
        select={()=>chooseFont(engine, f.id)}><span style={{fontFamily:fontFamilyCss(f.id),fontSize:15}}>{f.label}</span></Choice>)}
    </div>
    <select aria-label="全部字体" value={font} onChange={e=>chooseFont(engine, e.target.value as typeof font)}>
      {TEXT_FONTS.map(f=><option key={f.id} value={f.id}>{f.label}{needsPack(f.id) ? " · 下载" : ""}</option>)}
    </select></section>
    <section><h3>字体大小</h3><div className="zj-row">
      {[18,28,40,60].map((n,i)=><Choice key={n} name={["小号","中号","大号","特大号"][i]} active={size===n}
        select={()=>engine.setFontSize(n)}>{["S","M","L","XL"][i]}</Choice>)}
    </div>
    <Adjust engine={engine} label="字号" value={size} min={14} max={240} change={n=>engine.setFontSize(n)}/></section>
    <section><h3>文本对齐</h3><div className="zj-row">
      {(["left","center","right"] as const).map((value,i)=>{
        const Icon=[AlignLeft,AlignCenter,AlignRight][i];
        return <Choice key={value} name={["左对齐","居中对齐","右对齐"][i]} active={value===align}
          select={()=>engine.applyStyle({textAlign:value})}><Icon size={17}/></Choice>;
      })}
    </div></section>
    <section>
      <Adjust engine={engine} label="字距" min={-0.1} max={1} step={0.01}
        value={text?.letterSpacing ?? engine.style.letterSpacing ?? 0} change={letterSpacing=>engine.setTextSpacing({letterSpacing})}/>
      <Adjust engine={engine} label="行距" min={0.9} max={2.6} step={0.05}
        value={text?.lineHeight ?? engine.style.lineHeight ?? 1.35} change={lineHeight=>engine.setTextSpacing({lineHeight})}/>
    </section>
  </>;
}

export function Inspector({engine,selected,kind}:PanelProps & {kind: "text" | "shape" | "eraser" | "media"}) {
  const mode=engine.eraserMode;
  return <div className="zj-properties" style={{order:2}} onMouseDown={e => {
    if (engine.editingTextId && e.target instanceof Element && e.target.closest("button")) e.preventDefault();
  }}>
    {kind==="eraser" ? <>
      <section><h3>橡皮擦</h3>
        <div className="zj-row">
          <Choice name="整物件" active={mode==="object"} select={()=>engine.setEraserMode("object")}><Eraser size={16}/>整物件</Choice>
          <Choice name="局部擦" active={mode==="partial"} select={()=>engine.setEraserMode("partial")}><Scissors size={16}/>局部擦</Choice>
        </div>
      </section>
      <Adjust engine={engine} label="大小" value={engine.eraserSize} min={4} max={160} change={n=>engine.setEraserSize(n)}/>
      <p>{mode==="object" ? "划过的物件先变淡，松手删除。按住 Option 或 Alt 划回可恢复。" : "只擦经过的手写部分，保留图形和文字。"}</p>
    </> : <>
      {kind==="text" && <TypeSettings engine={engine} selected={selected}/>}
      {kind==="shape" && <Shapes engine={engine} selected={selected}/>}
      <Adjust engine={engine} label="透明度" min={0} max={100} unit="%" value={Math.round(engine.style.opacity*100)}
        change={value=>engine.applyStyle({opacity:value/100})}/>
    </>}
  </div>;
}

export function LinkEditor({engine, item, onDone}: {engine: SketchEngine; item?: SceneElement; onDone?:()=>void}) {
  const current = item?.type === "web" ? item.url : item?.link ?? "";
  const [value,setValue] = useState(current);
  const [error,setError] = useState(false);
  const [expanded,setExpanded] = useState(!item);
  const add = () => {
    if (!safeWebUrl(value) || !(item ? engine.setLink(value) : engine.insertWeb(value))) { setError(true); return; }
    setError(false);
    setExpanded(false);
    setValue("");
    onDone?.();
  };
  return <div className="zj-link">
    {item && <div className="zj-row">
      <button type="button" onClick={()=>{setValue(current);setExpanded(!expanded);setError(false);}}>
        <Link2 size={15}/>{current ? "编辑链接" : "添加链接"}</button>
      {current && item.type!=="web" && <>
        <button type="button" title={current} aria-label="打开链接" onClick={()=>void openLink(current)}><ArrowUpRight size={16}/></button>
        <button type="button" title="移除链接" aria-label="移除链接" onClick={()=>{engine.setLink("");setExpanded(false);}}><Link2Off size={16}/></button>
      </>}
    </div>}
    {expanded && <>
      <div className="zj-row">
        <input type="url" aria-label={item?"链接地址":"网页地址"} placeholder="https://" value={value}
          onChange={e=>{setValue(e.target.value);setError(false);}}
          onKeyDown={e=>{if(e.key==="Enter" && !e.nativeEvent.isComposing){e.preventDefault();add();}}}/>
        <button type="button" onClick={add}>{item ? "确定" : <><Globe size={15}/>插入网页</>}</button>
      </div>
      {error && <p role="alert">请输入完整的 https:// 网页地址</p>}
      {!item && engine.project && <p>网页以卡片保存，点击「打开网页」在浏览器中查看。</p>}
    </>}
  </div>;
}
