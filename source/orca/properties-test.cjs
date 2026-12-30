// Exercise the built editor with isolated Orca sessions. Never use the real
// clipboard, open a browser tab outside the test or contact a linked website.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
const { join } = require("node:path");

const dist = join(__dirname, "dist");
const editorUrl = pathToFileURL(join(dist, "index.html")).href;
const blank = readFileSync(join(dist, "blank.zhijian"), "utf8");
const errors = [];
const requests = [];

async function openFile(browser, text) {
  const page = await browser.newPage({
    viewport: { width: 1350, height: 900 },
    deviceScaleFactor: 1,
    offline: true,
  });
  page.setDefaultTimeout(6000);
  page.on("pageerror", e => errors.push(e.message));
  await page.route(/^https?:/, route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.addInitScript(initial => {
    Object.defineProperty(window, "localStorage", { get() { throw Error("No site storage"); } });
    const doc = window.doc = {
      value: initial, saved: initial, changes: 0, readOnly: false,
      change(next) { this.value = next; this.changes++; },
      async flush() { this.saved = this.value; },
      onReplace(callback) { window.replace = callback; },
    };
    window.opened = [];
    window.orca = {
      document: { session: async () => doc, getViewState: () => null, setViewState() {} },
      shell: { openExternal: async url => { window.opened.push(url); return { opened: true }; } },
    };
  }, text);
  await page.goto(editorUrl);
  await page.waitForSelector('canvas[aria-label="画布"]');
  await page.waitForFunction(() => document.querySelector('nav button[aria-label="选择"]'));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  return page;
}

const button = (page, name) => page.getByRole("button", { name, exact: true })
  .or(page.locator('button[title="' + name + '"]:visible')).first();
const radius = page => page.locator('input[type="number"][aria-label="圆角数值"]:visible');
const inspector = page => page.locator(".zj-properties:visible");
async function expectNoPanel(page, step) {
  // Let React commit any delayed toolbar update before checking absence.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await inspector(page).count(), 0, step + " · 属性面板应收起");
  assert.equal(await page.getByText(/^已选 \d+ 个$/).first().isVisible(), false, step + " · 选中信息应收起");
}
async function clickBlank(page) {
  await page.mouse.click(1110, 630);
  await expectNoPanel(page, "点画布空白处");
}
const items = page => page.evaluate(() => {
  const file = JSON.parse(window.doc.value);
  return file.sketches.find(s => s.id === file.activeId).elements;
});
async function savedText(page) {
  await page.waitForFunction(() => window.doc.changes > 0 && window.doc.saved === window.doc.value);
  return page.evaluate(() => window.doc.saved);
}
async function checkShape(page, strokeStyle) {
  const rect = (await items(page)).find(x => x.type === "rect");
  assert.ok(rect, "A rectangle must exist");
  assert.equal(rect.cornerRadius, 26);
  assert.equal(rect.strokeStyle, strokeStyle);
  assert.equal(rect.roughness, 0);
}
async function checkText(page) {
  const text = (await items(page)).find(x => x.type === "text");
  assert.equal(text?.text, "标题很长\n纸间");
  assert.equal(text.fontSize, 40);
  assert.equal(text.textAlign, "center");
  assert.equal(text.font, "marker");
}

// Read consecutive screen columns, not just the pointer events themselves.
// The broad test stripe remains empty on the page even after inserting a card.
async function redCoverage(page) {
  return page.locator('canvas[aria-label="画布"]').evaluate(async canvas => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const { width, height, data } = canvas.getContext("2d").getImageData(460, 714, 390, 13);
    let columns = 0;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = 4 * (width * y + x);
        if (data[i] > 160 && data[i] - data[i+1] > 55 && data[i] - data[i+2] > 55) {
          columns++;
          break;
        }
      }
    }
    return columns / width;
  });
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    let page = await openFile(browser, blank);
    await page.keyboard.press("r");
    await expectNoPanel(page, "选择矩形工具");
    await page.mouse.move(440, 230);
    await page.mouse.down();
    await page.mouse.move(735, 420, { steps: 8 });
    await page.mouse.up();
    await expectNoPanel(page, "刚画完矩形");
    // Hit the top stroke away from the corner and midpoint resize handles.
    await page.mouse.click(505, 231);
    await inspector(page).waitFor({ state: "visible" });
    await radius(page).fill("26");
    await radius(page).press("Enter");
    assert.equal((await items(page))[0].cornerRadius, 26);
    await button(page, "虚线").click();
    assert.equal((await items(page))[0].strokeStyle, "dashed");
    await button(page, "点线").click();
    assert.equal((await items(page))[0].strokeStyle, "dotted");
    await button(page, "规整").click();
    await checkShape(page, "dotted");

    await clickBlank(page);
    const first = await savedText(page);
    await page.close();
    page = await openFile(browser, first);
    await expectNoPanel(page, "重新打开画布");
    await page.mouse.click(505, 231);
    assert.equal(await radius(page).inputValue(), "26");
    // Force a fresh serialization to test the decoder, not just the file string.
    await page.keyboard.press("t");
    await expectNoPanel(page, "从矩形属性切到文字工具");
    await page.mouse.click(830, 520);
    const editor = page.locator('textarea[aria-label="文字"]');
    await editor.fill("标题很长\n纸间");
    await expectNoPanel(page, "正在输入文字");
    await editor.press("Control+Enter");
    await editor.waitFor({ state: "hidden" });
    await expectNoPanel(page, "刚输入完文字");
    await checkShape(page, "dotted");
    console.log("OK · 矩形数值圆角、虚线、点线、规整、关页重开");
    await page.mouse.click(866, 520);
    await inspector(page).waitFor({ state: "visible" });
    // Re-enter text editing from an explicitly selected object. This checks
    // the open-to-hidden transition as well as starting with a blank canvas.
    await page.keyboard.press("Enter");
    await editor.waitFor({ state: "visible" });
    await expectNoPanel(page, "重新编辑已有文字");
    await editor.press("Control+Enter");
    await editor.waitFor({ state: "hidden" });
    await expectNoPanel(page, "重新编辑完成");
    await page.mouse.click(866, 520);
    await button(page, "大号").click();
    await button(page, "居中对齐").click();
    await button(page, "小赖").click();
    await checkText(page);

    await clickBlank(page);
    console.log("OK · 选工具、绘制和编辑时隐藏属性，主动点边或文字后显示，点空白收起");
    const second = await savedText(page);
    await page.close();
    page = await openFile(browser, second);
    const address = "https://example.invalid/paper/preview?sheet=2#note";
    const pasted = await page.locator('canvas[aria-label="画布"]').evaluate((canvas, url) => {
      const data = new DataTransfer();
      data.setData("text/plain", url);
      canvas.focus();
      const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    }, address);
    assert.ok(pasted);
    const list = await items(page);
    assert.equal(list.length, 3);
    assert.equal(list.filter(x => x.type === "web" && x.url === address).length, 1);
    await checkText(page);
    console.log("OK · 中文字号、居中、小赖、重开保留");
    const cardCenter = await page.evaluate(() => {
      const file = JSON.parse(window.doc.value);
      const sheet = file.sketches.find(s => s.id === file.activeId);
      const web = sheet.elements.find(x => x.type === "web");
      return [sheet.view.x + (web.x + web.width / 2) * sheet.view.zoom,
              sheet.view.y + (web.y + web.height / 2) * sheet.view.zoom];
    });
    await page.mouse.click(...cardCenter);
    const open = button(page, "打开网页");
    await open.waitFor({ state: "visible" });
    assert.deepEqual(await page.evaluate(() => window.opened), []);
    assert.equal(await page.locator("iframe").count(), 0);
    await open.click();
    assert.deepEqual(await page.evaluate(() => window.opened), [address]);
    assert.equal(await page.locator("iframe").count(), 0);
    assert.deepEqual(requests, []);
    console.log("OK · HTTPS 单行粘贴、网页卡片、仅点击调用宿主、无网络请求");

    const beforeLaser = await savedText(page);
    await page.keyboard.press("k");
    assert.equal(await redCoverage(page), 0);
    await page.mouse.move(450, 720);
    await page.mouse.down();
    await page.mouse.move(860, 720, { steps: 3 });
    const coverage = await redCoverage(page);
    await page.mouse.up();
    assert.ok(coverage > 0.96, "Laser coverage was " + coverage);
    await page.waitForTimeout(900);
    assert.equal(await redCoverage(page), 0, "Laser should fade away after release");
    assert.equal(await page.evaluate(() => window.doc.value), beforeLaser, "Laser must not change the file");
    assert.deepEqual(errors, []);
    assert.deepEqual(requests, []);
    console.log("OK · 激光稀疏采样仍连续、松开消失、未写入画布");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
