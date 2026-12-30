// The standalone page a 笔记本 opens as. Everything it needs lives in this
// one file: page pictures, the binding, the reader, and the editable draft.
//   mode "top"  — bound along the top, pages flip up over the binding
//   mode "left" — bound along the left, pages flip over to the left
//   mode "book" — a hardbound book, read as two-page spreads

type ViewerInput = {
  title: string;
  kind: string;
  kindLabel: string;
  mode: "top" | "left" | "book";
  width: number;
  height: number;
  pages: string[];
  overlay: string;
  marginTop: number;
  marginLeft: number;
  sheet: string;
  desk: string;
  dark: boolean;
  docScript: string;
};

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
}

function safeJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

const STYLE = `
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{
  --desk:#efeee9;--ink:#34353a;--soft:#66676e;--accent:#525783;
  --paperBack:#fbf9f3;--endpaper:#f7f4eb;--edge:#e1dbd0;--rim:#fffcf6;
  --card:#fffefa;--rule:#3538451f;--hover:#5257830e;--gold:#b79a62;
  --serif:"Iowan Old Style","Songti SC","STSong","Noto Serif CJK SC",Georgia,serif;
  --gap:clamp(16px,3.5vw,72px);--top:calc(64px + env(safe-area-inset-top));
  --bottom:calc(96px + env(safe-area-inset-bottom));
  --shadow:0 2px 4px #352e2417,0 8px 14px #352e2414,0 20px 34px -10px #352e2426;
  background:var(--desk);color:var(--ink);font:14px/1.5 "PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  overflow:hidden;-webkit-font-smoothing:antialiased;font-variant-numeric:tabular-nums;
}
body.dark{
  color-scheme:dark;--desk:#232429;--ink:#efeee9;--soft:#bbbcc5;--accent:#c0c5f0;
  --paperBack:#302f32;--endpaper:#343337;--edge:#49474a;--rim:#615f5f;
  --card:#303137;--rule:#fff2;--hover:#ffffff10;--gold:#d7b978;
  --shadow:0 2px 5px #0003,0 10px 25px #0004;
}
body.mode-top{--cover:#acaa9e}
body.mode-left{--cover:#7e8c9e}
body.mode-book{--cover:#505878}
body.dark.mode-top{--cover:#665e56}
body.dark.mode-left{--cover:#4a5163}
svg{display:block;flex:none;width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
header{position:fixed;inset:0 0 auto;height:var(--top);display:flex;align-items:center;gap:22px;
  padding:env(safe-area-inset-top) var(--gap) 0;z-index:5;pointer-events:none;background:var(--desk)}
h1{min-width:0;display:flex;align-items:center;gap:11px;font-size:15px;font-weight:500;letter-spacing:.025em}
h1 svg{color:var(--accent);width:21px;height:21px}
h1 span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.count{margin-left:auto;flex:none;white-space:nowrap;font-size:12px;color:var(--soft);letter-spacing:.035em}
#stage{position:fixed;inset:var(--top) var(--gap) var(--bottom);display:grid;place-items:center;perspective:4200px;perspective-origin:50% 35%;touch-action:pinch-zoom}
.book{position:relative;width:var(--bw);height:var(--bh);transform-style:preserve-3d}
.book>*:not(.hit){pointer-events:none}
.hit{position:absolute;inset:0 0 0 auto;width:50%;z-index:1000;cursor:pointer;background:none;border:0;padding:0;-webkit-tap-highlight-color:transparent}
.hit.prev{left:0;right:auto;cursor:w-resize}.hit.next{cursor:e-resize}
.back,.board{position:absolute;background-color:var(--cover);border-radius:5px;box-shadow:var(--shadow)}
.board,.back{background-image:repeating-linear-gradient(0deg,#ffffff09 0 1px,transparent 1px 3px),
  repeating-linear-gradient(90deg,#0d14210a 0 1px,transparent 1px 3px)}
.mode-top .back{inset:var(--mt) -5px -10px}
.mode-left .back{inset:-5px -10px -5px var(--ml)}
.back:before,.endpaper:before{content:"";position:absolute;border-radius:2px;pointer-events:none}
.mode-top .back:before{
  inset:0 5px 4px;background:repeating-linear-gradient(to top,var(--edge) 0 1px,var(--rim) 1px 2px);
}
.mode-left .back:before{
  inset:5px 4px 5px 0;background:repeating-linear-gradient(to left,var(--edge) 0 1px,var(--rim) 1px 2px);
}
.page{position:absolute;left:var(--ml);top:var(--mt);width:var(--pw);height:var(--ph);transform-style:preserve-3d}
.mode-top .page{transform-origin:50% 0}
.mode-left .page{transform-origin:0 50%}
.face{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;border-radius:2px}
.face img{display:block;width:100%;height:100%;border-radius:inherit;user-select:none;-webkit-user-drag:none}
.front{background:var(--paper);box-shadow:0 1px 2px #352e241a}
.backside{background:var(--paperBack);box-shadow:inset 0 0 40px #352e2412}
.mode-top .backside{transform:rotateX(180deg)}
.mode-left .backside{transform:rotateY(180deg)}
.page.off{visibility:hidden}
.page.flip,.page.unflip{animation-duration:.62s;animation-timing-function:cubic-bezier(.38,.03,.22,1);animation-fill-mode:forwards}
.mode-top .page.flip{animation-name:flipUp}.mode-top .page.unflip{animation-name:flipDown}
.mode-left .page.flip{animation-name:flipLeft}.mode-left .page.unflip{animation-name:flipRight}
@keyframes flipUp{0%{transform:rotateX(0)}100%{transform:rotateX(180deg)}}
@keyframes flipDown{0%{transform:rotateX(180deg)}100%{transform:rotateX(0)}}
@keyframes flipLeft{0%{transform:rotateY(0)}100%{transform:rotateY(-180deg)}}
@keyframes flipRight{0%{transform:rotateY(-180deg)}100%{transform:rotateY(0)}}
.page.flip .face{animation:fadeOut .62s linear forwards}
.page.unflip .face{animation:fadeIn .62s linear forwards}
@keyframes fadeOut{0%,76%{opacity:1}100%{opacity:0}}
@keyframes fadeIn{0%{opacity:0}22%,100%{opacity:1}}
.binding{position:absolute;inset:0;width:100%;height:100%;z-index:90;transform:translateZ(2px)}
.board{top:-7px;bottom:-8px;width:calc(var(--pw) + 10px)}
.board.l{left:-10px;border-radius:5px 1px 1px 5px}
.board.r{left:50%;border-radius:1px 5px 5px 1px}
.spine{position:absolute;left:calc(50% - 8px);width:16px;top:-9px;bottom:-10px;background:linear-gradient(90deg,#363d5e,#697191 45%,#363d5e);border-radius:3px}
.endpaper{position:absolute;top:0;width:50%;height:100%;background:var(--endpaper);container-type:size;isolation:isolate}
.endpaper.l{left:0;border-radius:2px 0 0 2px;box-shadow:-1px 1px var(--edge),-2px 2px var(--rim),-3px 3px var(--edge),-4px 4px var(--rim)}
.endpaper.r{right:0;border-radius:0 2px 2px 0;box-shadow:1px 1px var(--edge),2px 2px var(--rim),3px 3px var(--edge),4px 4px var(--rim)}
.frontispiece{position:absolute;inset:5% 9%;overflow:hidden;display:flex;align-items:center;justify-content:center;flex-direction:column;text-align:center;color:var(--ink)}
.frontispiece strong{font-family:var(--serif);font-weight:500;font-size:clamp(9px,min(7cqw,10cqh),38px);line-height:1.38;letter-spacing:.065em;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;text-wrap:balance}
.ornament{display:flex;align-items:center;gap:min(2cqw,10px);margin:min(3cqw,4cqh,18px) 0;color:var(--gold)}
.ornament:before,.ornament:after{content:"";width:min(8cqw,42px);height:1px;background:currentColor}
.ornament svg{width:clamp(7px,min(3.2cqw,5cqh),14px);height:auto;fill:currentColor;stroke:none}
.frontispiece small{font-size:clamp(8px,min(3cqw,6cqh),13px);white-space:pre;color:var(--soft);letter-spacing:.12em}
.leaf{position:absolute;inset:0 0 0 50%;transform-origin:0 50%;transform-style:preserve-3d;transition:transform .72s cubic-bezier(.5,.08,.2,1)}
.leaf.turned{transform:rotateY(-180deg)}
.leaf .face{border-radius:0 2px 2px 0;background:var(--paper)}
.leaf .face.verso{transform:rotateY(180deg);border-radius:2px 0 0 2px}
.leaf .face::after,.endpaper::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;
  background:linear-gradient(var(--fold),#2f282026,rgba(65,56,45,.05) 3.5%,transparent 9%)}
.recto,.endpaper.r{--fold:90deg}.verso,.endpaper.l{--fold:270deg}
.leaf .face.blank{background:var(--endpaper)}
nav{position:fixed;left:50%;bottom:calc(20px + env(safe-area-inset-bottom));transform:translateX(-50%);
  display:flex;gap:3px;align-items:center;padding:5px;border-radius:16px;background:var(--card);box-shadow:0 1px 2px #24251e0d,0 4px 16px #24251e0c;
  border:1px solid var(--rule);z-index:6;white-space:nowrap}
nav button{display:flex;align-items:center;justify-content:center;gap:7px;font:inherit;font-size:12px;
  color:var(--ink);background:transparent;border:0;border-radius:10px;height:36px;min-width:36px;
  padding:0 10px;cursor:pointer;transition:background .15s,color .15s}
nav button:hover:not(:disabled),nav button[aria-pressed="true"]{background:var(--hover);color:var(--accent)}
nav button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
nav button:disabled{opacity:.28;cursor:default}
nav .arrow{padding:0;color:var(--accent)}
nav .arrow svg{width:20px;height:20px}
nav #save svg{color:var(--accent)}
nav .sep{height:18px;width:1px;background:var(--rule);margin:0 4px}
nav .pos{min-width:63px;text-align:center;font-size:12px;letter-spacing:.035em;color:var(--ink)}
#scroll{position:fixed;inset:var(--top) 0 0;overflow-y:auto;padding:16px var(--gap) calc(var(--bottom) + 12px);display:none;overscroll-behavior:contain}
body.scrolling #scroll{display:block}
body.scrolling #stage,body.scrolling footer,body.scrolling .spread-icon,body:not(.scrolling) .flip-icon{display:none}
.sheet{position:relative;margin:0 auto 50px;width:min(var(--sw),100%)}
.sheet:last-child{margin-bottom:0}
.sheet .pic{position:absolute;display:block;height:auto;border-radius:2px;box-shadow:var(--shadow)}
.sheet .over{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.sheet .num{position:absolute;right:0;bottom:-25px;font-size:11px;letter-spacing:.08em;color:var(--soft)}
footer{position:fixed;left:var(--gap);bottom:35px;font-size:12px;color:var(--soft);pointer-events:none}
@media(max-width:920px){footer{display:none}}
@media(max-width:560px){
  body{--top:calc(54px + env(safe-area-inset-top));--bottom:calc(84px + env(safe-area-inset-bottom));--gap:12px}
  header{gap:10px;font-size:12px}h1{font-size:14px;gap:7px}.count{font-size:11px}
  nav{bottom:calc(14px + env(safe-area-inset-bottom))}nav button{min-width:40px;height:40px;padding:0}
  nav button span{display:none}
}
@media(max-height:440px){
  body{--top:38px;--bottom:56px}header{font-size:12px}nav{bottom:5px;padding:2px}nav button{height:32px}
  footer{display:none}
}
@media(prefers-reduced-motion:reduce){.page.flip,.page.unflip,.page.flip .face,.page.unflip .face{animation-duration:.01s}.leaf{transition-duration:.01s}}
`;

const SCRIPT = `
(function(){
  var cfg = window.__NOTEBOOK__;
  var n = cfg.pages.length;
  var mode = cfg.mode;
  var isBook = mode === "book";
  var book = document.getElementById("book");
  var hitPrev = document.getElementById("hitPrev");
  var pos = document.getElementById("pos");
  var count = document.getElementById("count");
  var prevBtn = document.getElementById("prev");
  var nextBtn = document.getElementById("next");
  var root = document.documentElement.style;
  var busy = false;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  var stage = document.getElementById("stage");
  var scroll = document.getElementById("scroll");
  var scrolling = false;
  var scrollIndex = 0;
  document.body.classList.add("mode-" + mode);

  function face(cls, src, alt){
    var div = document.createElement("div");
    div.className = "face " + cls;
    if (src) {
      var img = document.createElement("img");
      img.alt = alt || ""; img.draggable = false; img.src = src;
      div.appendChild(img);
    }
    return div;
  }
  function add(node){ book.insertBefore(node, hitPrev); return node; }

  /* ---------- a pad bound on one edge: top or left ---------- */
  var index = 0;
  var pages = [];

  function buildStack(){
    var backCover = document.createElement("div");
    backCover.className = "back";
    book.insertBefore(backCover, book.firstChild);
    cfg.pages.forEach(function(src, i){
      var page = document.createElement("div");
      page.className = "page";
      page.appendChild(face("front", src, "第 " + (i + 1) + " 页"));
      page.appendChild(face("backside"));
      pages.push(add(page));
    });
    if (cfg.overlay) {
      var over = document.createElement("img");
      over.className = "binding"; over.alt = ""; over.src = cfg.overlay;
      add(over);
    }
  }
  function layoutStack(){
    var availW = Math.max(1, stage.clientWidth - 24);
    var availH = Math.max(1, stage.clientHeight - 24);
    var fullW = cfg.width + cfg.marginLeft, fullH = cfg.height + cfg.marginTop;
    var s = Math.min(availW / fullW, availH / fullH);
    var pw = cfg.width * s, ph = cfg.height * s, ml = cfg.marginLeft * s, mt = cfg.marginTop * s;
    root.setProperty("--pw", pw + "px");
    root.setProperty("--ph", ph + "px");
    root.setProperty("--ml", ml + "px");
    root.setProperty("--mt", mt + "px");
    root.setProperty("--bw", fullW * s + "px");
    root.setProperty("--bh", fullH * s + "px");
  }
  function paintStack(){
    pages.forEach(function(page, i){
      var depth = i - index;
      page.style.zIndex = String(n - i);
      if (depth < 0) {
        if (!page.classList.contains("flip")) page.classList.add("off");
        return;
      }
      page.classList.remove("off");
      if (depth > 2) { page.classList.add("off"); return; }
      if (!page.classList.contains("unflip")) {
        page.style.transform = mode === "top"
          ? "translateY(" + depth * 1.5 + "px) translateZ(" + -depth + "px)"
          : "translateX(" + depth * 1.5 + "px) translateZ(" + -depth + "px)";
      }
    });
    pos.textContent = (index + 1) + " / " + n;
    count.textContent = "第 " + (index + 1) + " 页，共 " + n + " 页";
    prevBtn.disabled = index <= 0;
    nextBtn.disabled = index >= n - 1;
  }
  function goStack(step){
    var target = index + step;
    if (busy || target < 0 || target >= n) return;
    busy = true;
    if (step > 0) {
      var page = pages[index];
      page.style.transform = "";
      page.classList.add("flip");
      index = target;
      paintStack();
      setTimeout(function(){ page.classList.remove("flip"); page.classList.add("off"); busy = false; }, reduced.matches ? 12 : 625);
    } else {
      index = target;
      var back = pages[index];
      back.style.transform = "";
      back.classList.remove("off");
      back.classList.add("unflip");
      paintStack();
      setTimeout(function(){ back.classList.remove("unflip"); paintStack(); busy = false; }, reduced.matches ? 12 : 625);
    }
  }

  /* ---------- a hardbound book, read in spreads ---------- */
  var leaves = [];
  var turned = 0;
  var maxTurn = 0;
  function buildBook(){
    ["board l","board r","spine","endpaper l","endpaper r"].forEach(function(cls){
      var div = document.createElement("div");
      div.className = cls;
      if (cls === "endpaper l") {
        div.appendChild(document.getElementById("frontispiece").content.cloneNode(true));
      }
      add(div);
    });
    var total = Math.ceil(n / 2);
    for (var i = 0; i < total; i++) {
      var leaf = document.createElement("div");
      leaf.className = "leaf";
      leaf.appendChild(face("recto", cfg.pages[2 * i], "第 " + (2 * i + 1) + " 页"));
      var verso = cfg.pages[2 * i + 1];
      leaf.appendChild(face("verso" + (verso ? "" : " blank"), verso, "第 " + (2 * i + 2) + " 页"));
      leaves.push(add(leaf));
    }
    maxTurn = n % 2 === 0 ? total : total - 1;
  }
  function layoutBook(){
    var availW = Math.max(1, stage.clientWidth - 32);
    var availH = Math.max(1, stage.clientHeight - 24);
    var s = Math.min(availW / (cfg.width * 2), availH / cfg.height);
    root.setProperty("--pw", cfg.width * s + "px");
    root.setProperty("--ph", cfg.height * s + "px");
    root.setProperty("--bw", cfg.width * s * 2 + "px");
    root.setProperty("--bh", cfg.height * s + "px");
  }
  function paintBook(){
    leaves.forEach(function(leaf, i){
      var isTurned = i < turned;
      leaf.classList.toggle("turned", isTurned);
      if (!leaf.dataset.moving) leaf.style.zIndex = String(isTurned ? 10 + i : 10 + leaves.length - i);
    });
    var shown = [];
    if (turned > 0) shown.push(turned * 2);
    if (turned * 2 + 1 <= n) shown.push(turned * 2 + 1);
    var label = shown.length > 1 ? shown[0] + "–" + shown[1] : String(shown[0]);
    pos.textContent = label + " / " + n;
    count.textContent = "第 " + label + " 页，共 " + n + " 页";
    prevBtn.disabled = turned <= 0;
    nextBtn.disabled = turned >= maxTurn;
  }
  function goBook(step){
    var target = turned + step;
    if (target < 0 || target > maxTurn) return;
    var leaf = leaves[step > 0 ? turned : target];
    leaf.dataset.moving = "1";
    leaf.style.zIndex = "999";
    turned = target;
    paintBook();
    setTimeout(function(){ delete leaf.dataset.moving; paintBook(); }, reduced.matches ? 12 : 730);
  }

  if (isBook) buildBook(); else buildStack();
  function layout(){
    if (scrolling) { jumpTo(scrollIndex); return; }
    if (isBook) layoutBook(); else layoutStack();
  }
  function paint(){
    if (scrolling) {
      pos.textContent = (scrollIndex + 1) + " / " + n;
      count.textContent = "第 " + (scrollIndex + 1) + " 页，共 " + n + " 页";
      prevBtn.disabled = scrollIndex <= 0;
      nextBtn.disabled = scrollIndex >= n - 1;
    } else if (isBook) paintBook(); else paintStack();
  }
  function jumpTo(i){
    scrollIndex = Math.min(Math.max(i, 0), n - 1);
    var target = scroll.children[scrollIndex];
    if (target) {
      // Let even a short last page reach the same reading position on tall screens.
      scroll.style.paddingBottom = "max(calc(var(--bottom) + 12px)," + (scroll.clientHeight - target.offsetHeight - 14) + "px)";
      scroll.scrollTop = target.offsetTop - 16;
    }
    paint();
  }
  function go(step){
    if (scrolling) jumpTo(scrollIndex + step);
    else if (isBook) goBook(step); else goStack(step);
  }
  hitPrev.onclick = function(){ go(-1); };
  document.getElementById("hitNext").onclick = function(){ go(1); };
  prevBtn.onclick = function(){ go(-1); };
  nextBtn.onclick = function(){ go(1); };
  document.addEventListener("keydown", function(e){
    if (scrolling || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === " " || e.key === "Enter") && e.target.tagName === "BUTTON") return;
    if (["ArrowRight","ArrowDown","PageDown"," ","Enter"].indexOf(e.key) >= 0) { e.preventDefault(); go(1); }
    if (["ArrowLeft","ArrowUp","PageUp","Backspace"].indexOf(e.key) >= 0) { e.preventDefault(); go(-1); }
  });
  var touch = null;
  stage.addEventListener("touchstart", function(e){
    var t = e.touches[0];
    touch = e.touches.length === 1 ? {x:t.clientX, y:t.clientY} : null;
  }, {passive:true});
  stage.addEventListener("touchcancel", function(){ touch = null; });
  stage.addEventListener("touchend", function(e){
    if (!touch || !e.changedTouches.length) return;
    var t = e.changedTouches[0];
    var dx = t.clientX - touch.x, dy = t.clientY - touch.y;
    touch = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 36) return;
    if (e.cancelable) e.preventDefault();
    go((Math.abs(dy) > Math.abs(dx) ? dy : dx) < 0 ? 1 : -1);
  }, {passive:false});

  // Track the page nearest the centre even when several small sheets fit.
  scroll.addEventListener("scroll", function(){
    if (!scrolling) return;
    var current = 0;
    var anchor = scroll.scrollTop + Math.min(scroll.clientHeight / 2, scroll.children[0].clientHeight / 2 + 16);
    for (var i = 1; i < scroll.children.length; i++) {
      if (scroll.children[i].offsetTop > anchor) break;
      current = i;
    }
    if (current !== scrollIndex) { scrollIndex = current; paint(); }
  }, {passive:true});
  var built = false;
  document.getElementById("mode").onclick = function(){
    var on = !scrolling;
    if (on && !built) {
      built = true;
      var fullW = cfg.width + cfg.marginLeft, fullH = cfg.height + cfg.marginTop;
      cfg.pages.forEach(function(src, i){
        var sheet = document.createElement("div");
        sheet.className = "sheet";
        sheet.style.aspectRatio = fullW + " / " + fullH;
        var pic = document.createElement("img");
        pic.className = "pic"; pic.alt = "第 " + (i + 1) + " 页"; pic.src = src;
        pic.style.left = (cfg.marginLeft / fullW * 100) + "%";
        pic.style.top = (cfg.marginTop / fullH * 100) + "%";
        pic.style.width = (cfg.width / fullW * 100) + "%";
        sheet.appendChild(pic);
        if (cfg.overlay) {
          var over = document.createElement("img");
          over.className = "over"; over.alt = ""; over.src = cfg.overlay;
          sheet.appendChild(over);
        }
        var num = document.createElement("span");
        num.className = "num"; num.textContent = (i + 1) + " / " + n;
        sheet.appendChild(num);
        scroll.appendChild(sheet);
      });
    }
    scrolling = on;
    document.body.classList.toggle("scrolling", on);
    var action = on ? "翻页看" : "平铺看";
    this.querySelector("span").textContent = action;
    this.title = action;
    this.setAttribute("aria-label", action);
    this.setAttribute("aria-pressed", String(on));
    if (on) {
      jumpTo(isBook ? Math.max(0, turned * 2 - 1) : index);
    } else {
      if (isBook) turned = Math.min(maxTurn, Math.floor((scrollIndex + 1) / 2));
      else index = scrollIndex;
      layout();
      paint();
    }
  };
  document.getElementById("save").onclick = function(){
    var text = document.getElementById("zhijian-doc").textContent;
    var blob = new Blob([text], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = cfg.title + ".json";
    a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
  };
  window.addEventListener("resize", layout);
  layout();
  paint();
})();
`;

export function notebookViewerHtml(input: ViewerInput) {
  const title = escapeHtml(input.title);
  const label = escapeHtml(input.kindLabel);
  const sheet = /^#[0-9a-f]{6}$/i.test(input.sheet) ? input.sheet : input.dark ? "#232429" : "#ffffff";
  const config = {
    title: input.title,
    mode: input.mode,
    width: input.width,
    height: input.height,
    pages: input.pages,
    overlay: input.overlay,
    marginTop: input.marginTop,
    marginLeft: input.marginLeft,
  };
  const sheetWidth = Math.min(input.width + input.marginLeft, 1100);
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="generator" content="纸间 · ${label}">
<title>${title} · ${label}</title>
<style>:root{--paper:${sheet};--sw:${sheetWidth}px}${STYLE}</style>
</head>
<body${input.dark ? ' class="dark"' : ""} data-kind="${escapeHtml(input.kind)}">
<header>
  <h1><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/></svg><span>${title}</span></h1>
  <span class="count" id="count"></span>
</header>
<template id="frontispiece">
  <div class="frontispiece">
    <strong>${title}</strong>
    <span class="ornament" aria-hidden="true"><svg viewBox="0 0 20 20"><path d="M10 0C11.4 7.8 12.2 8.6 20 10C12.2 11.4 11.4 12.2 10 20C8.6 12.2 7.8 11.4 0 10C7.8 8.6 8.6 7.8 10 0Z"/></svg></span>
    <small>纸间  ·  共 ${input.pages.length} 页</small>
  </div>
</template>
<main id="stage">
  <div class="book" id="book">
    <button type="button" tabindex="-1" aria-hidden="true" class="hit prev" id="hitPrev" aria-label="上一页"></button>
    <button type="button" tabindex="-1" aria-hidden="true" class="hit next" id="hitNext" aria-label="下一页"></button>
  </div>
</main>
<section id="scroll" aria-label="平铺阅读"></section>
<nav aria-label="阅读工具">
  <button class="arrow" id="prev" aria-label="上一页" title="上一页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14.5 6-6 6 6 6"/></svg></button>
  <span class="pos" id="pos" aria-live="polite"></span>
  <button class="arrow" id="next" aria-label="下一页" title="下一页"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.5 6 6 6-6 6"/></svg></button>
  <span class="sep"></span>
  <button id="mode" aria-label="平铺看" title="平铺看" aria-pressed="false">
    <svg class="spread-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/></svg>
    <svg class="flip-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>
    <span>平铺看</span>
  </button>
  <button id="save" aria-label="下载原稿" title="下载原稿，拖进纸间继续编辑">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>
    <span>下载原稿</span>
  </button>
</nav>
<footer>纸间 · ${label}　拖入纸间可继续编辑</footer>
${input.docScript}
<script>window.__NOTEBOOK__=${safeJson(config)};</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}
