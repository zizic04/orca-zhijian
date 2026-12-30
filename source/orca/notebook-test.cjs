// Run against a local production build: node orca/notebook-test.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const dist = path.join(__dirname, 'dist');
const album = JSON.parse(fs.readFileSync(path.join(dist, 'blank.zhijian'), 'utf8'));
// Five square sheets in one row, each 800 units wide with an 88-unit gap.
// Colored marks let us verify actual page order, including the last odd spread.
const colors = ['#ff0000', '#00ff00', '#0000ff', '#ff00ff', '#00ffff'];
Object.assign(album.sketches[0], {
  paper: 'plain', frame: 'square', columns: 5, activePageId: 'page-4',
  pages: colors.map((_, i) => ({ id: 'page-' + (i + 1), frame: 'square', note: '', effect: 'glide' })),
  elements: colors.map((color, i) => ({
    id: 'mark-' + i, type: 'rect', x: (i - 2) * 888 - 160, y: -160,
    width: 320, height: 320, stroke: color, fill: color, fillStyle: 'solid',
    strokeWidth: 1, roughness: 0, opacity: 1, seed: i + 1,
  })),
  updatedAt: 5, view: { x: 520, y: 360, zoom: 0.4 },
});

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      viewport: { width: 1250, height: 820 }, offline: true, acceptDownloads: false,
    });
    page.setDefaultTimeout(6000);
    const errors = [], requests = [], exports = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if (/^https?:/i.test(request.url())) requests.push(request.url());
    });
    page.on('websocket', socket => requests.push(socket.url()));
    page.on('download', download => exports.push(download.suggestedFilename()));
    page.on('popup', popup => { exports.push('popup'); void popup.close(); });
    await page.addInitScript(text => {
      Object.defineProperty(window, 'localStorage', { get() { throw Error('unavailable in sandbox'); } });
      window.doc = {
        value: text, readOnly: false, changes: 0,
        change(next) { this.changes++; this.value = next; },
        flush: async () => {}, onReplace() {},
      };
      window.exportsRequested = [];
      window.orca = {
        document: {
          session: async () => window.doc,
          getViewState: () => null,
          setViewState: state => { window.savedView = state; },
        },
        files: { saveAs: async opts => { window.exportsRequested.push(opts.suggestedName); } },
        shell: { openExternal: url => { window.exportsRequested.push(url); return false; } },
      };
      // Detect even an accidental save prompt that has not yet reached Orca.
      const showModal = HTMLDialogElement.prototype.showModal;
      HTMLDialogElement.prototype.showModal = function () {
        window.exportsRequested.push('native dialog');
        return showModal.call(this);
      };
    }, JSON.stringify(album));
    await page.goto(pathToFileURL(path.join(dist, 'index.html')).href);
    await page.waitForSelector('canvas[aria-label="画布"]');
    await page.waitForFunction(() => !!window.savedView);
    const capture = () => page.evaluate(() => ({
      changes: window.doc.changes, text: window.doc.value, view: window.savedView,
      exports: window.exportsRequested,
    }));
    const before = await capture();
    assert.equal(before.changes, 0);
    assert.deepEqual(before.exports, []);

    const dialog = page.getByRole('dialog');
    const preview = dialog.locator('canvas[aria-label="笔记本预览"]');
    const button = name => dialog.getByRole('button', { name, exact: true });
    const kinds = dialog.getByRole('radiogroup', { name: '笔记本类型' });
    async function openSettings() {
      await page.getByRole('button', { name: '导出', exact: true }).click();
      await page.getByRole('menuitem', { name: /导出笔记本/ }).click();
      await kinds.waitFor();
      assert.equal(await kinds.getByRole('radio').count(), 5);
    }

    async function expectPages(...pages) {
      await preview.waitFor();
      // Sample a small copy of the canvas, independent of device scale or page labels.
      await page.waitForFunction(expected => {
        const canvas = document.querySelector('canvas[aria-label="笔记本预览"]');
        if (!canvas?.width || !canvas.height) return false;
        const sample = document.createElement('canvas');
        sample.width = 160;
        sample.height = 96;
        const ctx = sample.getContext('2d');
        ctx.drawImage(canvas, 0, 0, sample.width, sample.height);
        const pixels = ctx.getImageData(0, 0, sample.width, sample.height).data;
        const counts = Array(6).fill(0);
        const positions = Array(6).fill(0);
        for (let i = 0; i < pixels.length; i += 4) {
          const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
          if (pixels[i + 3] < 180 || Math.max(r, g, b) - Math.min(r, g, b) < 150) continue;
          const mask = (r > 128 ? 4 : 0) | (g > 128 ? 2 : 0) | (b > 128 ? 1 : 0);
          const id = [0, 3, 2, 5, 1, 4, 0, 0][mask];
          counts[id]++;
          positions[id] += (i / 4) % sample.width;
        }
        const seen = [1, 2, 3, 4, 5].filter(id => counts[id] > 15);
        seen.sort((a, b) => positions[a] / counts[a] - positions[b] / counts[b]);
        return seen.join(',') === expected.join(',');
      }, pages);
    }

    await openSettings();
    const bindings = new Set();
    for (const kind of ['顶部线圈', '侧边线圈', '活页夹', '拍纸本', '精装书']) {
      const radio = kinds.getByRole('radio', { name: new RegExp(kind) });
      await radio.click();
      assert.equal(await radio.getAttribute('aria-checked'), 'true');
      await button('预览笔记本').click();
      const book = kind === '精装书';
      const first = [1];
      const next = book ? [2, 3] : [2];
      await expectPages(...first);
      assert.equal(await dialog.count(), 1);
      // Compare the first-page artwork without saving screenshots or writing a file.
      bindings.add(await preview.evaluate(canvas => {
        const copy = document.createElement('canvas');
        copy.width = 240;
        copy.height = 180;
        copy.getContext('2d').drawImage(canvas, 0, 0, copy.width, copy.height);
        return copy.toDataURL();
      }));
      await page.keyboard.press('ArrowRight');
      await expectPages(...next);
      await button('上一页').click();
      await expectPages(...first);
      await button('下一页').click();
      await expectPages(...next);
      await page.keyboard.press('ArrowLeft');
      await expectPages(...first);
      if (book) {
        await button('下一页').click();
        await expectPages(2, 3);
        await button('下一页').click();
        await expectPages(4, 5);
        await page.keyboard.press('ArrowLeft');
        await expectPages(2, 3);
        await page.setViewportSize({ width: 375, height: 720 });
        await page.waitForFunction(() => document.querySelector('.zj-reader-stage').clientWidth <= 375);
        const width = (await preview.boundingBox()).width;
        await button('放大阅读').click();
        assert.ok((await preview.boundingBox()).width > width * 2);
        await button('适应窗口').click();
        await expectPages(2, 3);
        await page.setViewportSize({ width: 1250, height: 820 });
        await page.waitForFunction(original => window.savedView.x === original.x && window.savedView.y === original.y &&
          document.querySelector('.zj-reader-stage').clientWidth > 1100, before.view);
      }
      if (kind === '顶部线圈' || book) await page.keyboard.press('Escape');
      else await button('返回设置').click();
      await kinds.waitFor();
      assert.equal(await radio.getAttribute('aria-checked'), 'true', kind + ' selection should survive preview');
      assert.equal(await preview.isVisible(), false);
      assert.deepEqual(await capture(), before, kind + ' preview should not edit or export');
    }
    assert.equal(bindings.size, 5, 'the five binding styles should render differently');
    await button('取消').click();
    await dialog.waitFor({ state: 'hidden' });
    await openSettings();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await page.waitForTimeout(350);
    assert.deepEqual(await capture(), before);
    assert.deepEqual(exports, []);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log('PASS five notebook bindings, page order, odd spread, buttons and keys, Esc and close, no writes/downloads/network');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
