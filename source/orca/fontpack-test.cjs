// Run after building dist. FONT_PACKS must point at the local release assets.
// Playwright uses a temporary profile. No site storage, clipboard or network credentials are needed.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join, resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

assert.ok(process.env.FONT_PACKS, "Set FONT_PACKS to the directory containing kai.zjfont");
const kaiPath = resolve(process.env.FONT_PACKS, "kai.zjfont");
const kaiBytes = readFileSync(kaiPath);
assert.ok(kaiBytes.length > 64, "Expected a real Kai font pack");
const dist = join(__dirname, "dist");
const blank = readFileSync(join(dist, "blank.zhijian"), "utf8");
const editorUrl = pathToFileURL(join(dist, "index.html")).href;
const sample = "山野手记：纸间";
const errors = [];
const requests = [];

async function contextFor(browser) {
  const context = await browser.newContext({
    viewport: { width: 1350, height: 900 }, deviceScaleFactor: 1,
    offline: true, acceptDownloads: false, serviceWorkers: "block",
  });
  context.setDefaultTimeout(10000);
  // Monitor attempts as well as successful requests. Font data must come from the selected file or IDB.
  context.on("request", request => {
    if (/^https?:|\.zjfont(?:[?#]|$)|\/fonts\/kai\//i.test(request.url())) requests.push(request.url());
  });
  await context.route(/^https?:/i, route => route.abort());
  context.on("page", page => {
    page.on("pageerror", e => errors.push(e.message));
    page.on("websocket", socket => requests.push(socket.url()));
    page.on("download", download => errors.push("unexpected download " + download.suggestedFilename()));
    page.on("popup", popup => { errors.push("unexpected popup"); void popup.close(); });
  });
  return context;
}

async function openFile(context, initial) {
  const page = await context.newPage();
  await page.addInitScript(text => {
    Object.defineProperty(window, "localStorage", { get() { throw Error("No site storage"); } });
    const doc = window.doc = {
      value: text, saved: text, changes: 0, readOnly: false,
      change(next) { this.value = next; this.changes++; },
      async flush() { this.saved = this.value; },
      onReplace(callback) { window.replace = callback; },
    };
    window.opened = [];
    window.orca = {
      document: { session: async () => doc, getViewState: () => null, setViewState() {} },
      shell: { openExternal: async url => { window.opened.push(url); return { opened: true }; } },
    };
  }, initial);
  await page.goto(editorUrl);
  await page.waitForSelector('canvas[aria-label="画布"]');
  await page.waitForSelector('nav button[aria-label="选择"]');
  return page;
}

const picker = page => page.locator('select[aria-label="全部字体"]:visible');
const download = page => page.getByRole("button", { name: /下载楷体/ });
const input = page => page.locator('input[type="file"][accept*="zjfont"]').first();
const opened = page => page.evaluate(() => window.opened);
const snapshot = page => page.evaluate(() => ({
  text: window.doc.value, saved: window.doc.saved, changes: window.doc.changes,
}));
const textItem = raw => {
  const file = JSON.parse(raw);
  const items = file.sketches.find(s => s.id === file.activeId).elements;
  assert.equal(items.length, 1);
  assert.equal(items[0].type, "text");
  assert.equal(items[0].text, sample);
  return items[0];
};

async function waitForRender(page) {
  // Let the editor schedule its font pass and flush any pending document writes.
  await page.waitForTimeout(400);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
}

async function expectKai(page, installed) {
  // fonts.check() can return true for a non-existent family. Inspect the loaded faces themselves.
  if (installed) {
    await page.waitForFunction(() => [...document.fonts].some(face =>
      face.family.replace(/["']/g, "") === "Zhijian Kai" && face.status === "loaded"));
  }
  const count = await page.evaluate(async text => {
    const faces = await document.fonts.load('32px "Zhijian Kai"', text);
    return faces.filter(f => f.family.replace(/["']/g, "") === "Zhijian Kai" && f.status === "loaded").length;
  }, sample);
  assert.equal(count > 0, installed, "Unexpected result loading the actual Kai glyphs");
}

async function visibleText(page) {
  // Sample only the text on the canvas, after clicking away to hide the selection overlay.
  await waitForRender(page);
  return page.locator('canvas[aria-label="画布"]').evaluate(canvas => {
    const pixels = canvas.getContext("2d").getImageData(810, 485, 260, 90).data;
    const active = [];
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 140 && pixels[i+3] > 180) active.push(i / 4);
    return active;
  });
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const context = await contextFor(browser);
    let page = await openFile(context, blank);
    await page.keyboard.press("t");
    await page.mouse.click(830, 520);
    const editor = page.locator('textarea[aria-label="文字"]');
    await editor.fill(sample);
    await editor.press("Control+Enter");
    await editor.waitFor({ state: "hidden" });
    await page.mouse.click(1110, 630);
    const originalInk = await visibleText(page);
    assert.ok(originalInk.length > 100, "Expected visible text before changing font");
    await expectKai(page, false);

    await page.mouse.click(866, 520);
    await picker(page).selectOption("kai");
    await download(page).waitFor();
    await waitForRender(page);
    assert.deepEqual(await opened(page), [], "Choosing a font must not open a browser");
    assert.deepEqual(requests, []);
    await download(page).click();
    await page.waitForFunction(() => window.opened.length > 0);
    const links = await opened(page);
    assert.equal(links.length, 1);
    assert.match(links[0], /^https:\/\/github\.com\/zizic04\/orca-zhijian\/releases\/download\/[\w.-]+\/kai\.zjfont$/);
    console.log("OK · 仅主动点击下载按钮才请求宿主打开对应的 GitHub 发布文件");

    const prior = await snapshot(page);
    // Preserve filename and length, change a byte in the payload. A length check alone should fail this test.
    const broken = Buffer.from(kaiBytes);
    broken[Math.floor(broken.length / 2)] ^= 1;
    await input(page).setInputFiles({ name: "kai.zjfont", mimeType: "application/octet-stream", buffer: broken });
    await page.getByText(/不完整|校验|无效|损坏|不匹配|有误|错误|失败|重新下载|无法导入|不是.*字体包|无法读取/).first().waitFor();
    await waitForRender(page);
    await expectKai(page, false);
    assert.deepEqual(await snapshot(page), prior, "A bad font pack must not change the drawing");
    assert.deepEqual(await opened(page), links);
    console.log("OK · 同名、同长度的损坏字体包被拒绝，文档未改动");

    await input(page).setInputFiles(kaiPath);
    await expectKai(page, true);
    await page.waitForFunction(() => {
      const file = JSON.parse(window.doc.value);
      return file.sketches.find(s => s.id === file.activeId).elements[0]?.font === "kai" &&
        window.doc.value === window.doc.saved;
    });
    assert.equal(await picker(page).inputValue(), "kai");
    await page.mouse.click(1110, 630);
    const loadedInk = await visibleText(page);
    assert.ok(loadedInk.length > 100);
    assert.notDeepEqual(loadedInk, originalInk, "The text pixels should change after installing Kai");
    const saved = (await snapshot(page)).saved;
    assert.equal(textItem(saved).font, "kai");
    assert.ok(Buffer.byteLength(saved) < 16384, "Do not embed the font pack in the drawing");
    assert.deepEqual(await opened(page), links, "No further shell calls expected");
    assert.ok(await page.evaluate(async () => (await indexedDB.databases()).length > 0), "Missing IndexedDB cache");
    await page.close();
    console.log("OK · 真实字体加载、选中文字应用楷体、保存不嵌入字库");

    // A fresh tab in the same temporary profile gets the saved drawing only, never another file input.
    page = await openFile(context, saved);
    await expectKai(page, true);
    const restoredInk = await visibleText(page);
    assert.deepEqual(restoredInk, loadedInk, "Offline reopen must reproduce the installed font");
    assert.deepEqual(await snapshot(page), { text: saved, saved, changes: 0 });
    assert.deepEqual(await opened(page), []);
    await context.close();
    console.log("OK · 关闭编辑器后离线重开，从 IndexedDB 恢复相同字形且不写回");

    // A fresh profile opens the same old drawing without the pack. It must remain readable and unmodified.
    const clean = await contextFor(browser);
    page = await openFile(clean, saved);
    const fallbackInk = await visibleText(page);
    assert.ok(fallbackInk.length > 100, "Fallback text disappeared");
    await expectKai(page, false);
    await page.mouse.click(866, 520);
    await picker(page).waitFor();
    await waitForRender(page);
    assert.deepEqual(await snapshot(page), { text: saved, saved, changes: 0 });
    assert.deepEqual(await opened(page), []);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    await clean.close();
    console.log("OK · 无字体包时保留旧画布、显示回退字形，无主动下载或联网");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
