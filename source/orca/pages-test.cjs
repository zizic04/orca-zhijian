// Run after building dist, with Playwright and local Chrome available: node orca/pages-test.cjs
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const dist = path.join(__dirname, 'dist');
const album = JSON.parse(fs.readFileSync(path.join(dist, 'blank.zhijian'), 'utf8'));
Object.assign(album.sketches[0], {
  pages: ['wide', 'wide', 'wide', 'poster'].map((frame, i) => ({
    id: 'page-' + (i + 1), frame, note: '', effect: i % 2 ? 'fade' : 'morph',
  })),
  columns: 2, activePageId: 'page-4', frame: 'poster',
  view: { x: 455, y: 342, zoom: 0.62 }, updatedAt: 5,
});

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1250, height: 820 }, offline: true });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(text => {
      window.doc = {
        value: text, readOnly: false, changes: 0,
        change(next) { this.value = next; this.changes++; },
        flush: async () => {}, onReplace() {},
      };
      window.orca = {
        document: {
          session: async () => window.doc,
          getViewState: () => null,
          setViewState: state => { window.savedView = state; },
        },
        files: {},
      };
      // Observe the actual offsets of each pair of page snapshots on the main canvas.
      const prototype = CanvasRenderingContext2D.prototype;
      const draw = prototype.drawImage;
      window.slides = [];
      prototype.drawImage = function (...args) {
        if (this.canvas.getAttribute('aria-label') === '画布' &&
            args.length === 3 && args[0] instanceof HTMLCanvasElement) {
          window.slides.push(args.slice(1));
        }
        return draw.apply(this, args);
      };
    }, JSON.stringify(album));

    const button = name => page.getByRole('button', { name, exact: true });
    const press = key => page.keyboard.press(key);
    const number = i => page.getByText(i + ' / 5', { exact: true }).waitFor();
    const selector = page.getByLabel('切换页面', { exact: true });
    const capture = () => page.evaluate(() => ({
      view: window.savedView, changes: window.doc.changes, text: window.doc.value,
    }));

    await page.goto(pathToFileURL(path.join(dist, 'index.html')).href);
    await page.waitForSelector('canvas[aria-label=画布]');
    await page.waitForFunction(() => !!window.savedView);
    await press('f');
    await button('加一页').click();
    await page.waitForFunction(() => JSON.parse(window.doc.value).sketches[0].pages.length === 5);
    await page.waitForTimeout(1000); // Let the editor's 820 ms camera glide settle.
    const before = await capture();
    const edited = JSON.parse(before.text).sketches[0];
    assert.equal(edited.columns, 2);
    assert.equal(edited.pages[4].frame, 'poster', 'one-click add should reuse the current page size');
    assert.equal(edited.activePageId, edited.pages[4].id);
    assert.equal(await selector.inputValue(), edited.activePageId);
    assert.ok(before.changes > 0);

    async function crossRow(direction, destination) {
      await page.evaluate(() => { window.slides = []; });
      await press(direction === 1 ? 'ArrowRight' : 'ArrowLeft');
      await number(destination);
      await page.waitForTimeout(450);
      const slides = await page.evaluate(() => window.slides);
      assert.ok(slides.length >= 2 && slides.length % 2 === 0, 'expected pairs of page snapshots');
      assert.ok(slides.every(([, y]) => y === 0), 'cross-row transition must stay horizontal');
      assert.ok(slides.some(([x], i) => i % 2 === 0 && x * direction < 0 && slides[i + 1][0] * direction > 0),
        'outgoing and incoming pages should move in the requested direction');
    }

    for (const useF5 of [false, true]) {
      if (useF5) {
        await page.evaluate(() => { delete document.fullscreenEnabled; });
        await press('F5');
      } else {
        // Reproduce an Orca sandbox with no native fullscreen permission.
        await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }));
        await button('播放').click();
      }
      await number(1);
      assert.equal(await button('上一页').isDisabled(), true);
      assert.equal(await button('左右').getAttribute('aria-pressed'), 'true');
      await press('ArrowLeft');
      await number(1);
      await button('下一页').click();
      await number(2);
      await page.waitForTimeout(450);
      await crossRow(1, 3);
      await crossRow(-1, 2);
      await button('点按下一页').click();
      await number(3);
      await press('ArrowRight');
      await number(4);
      await press('ArrowRight');
      await number(5);
      assert.equal(await button('下一页').isDisabled(), true);
      await press('ArrowRight');
      await number(5);
      await button('点按上一页').click();
      await number(4);
      await button('叠化').click();
      await press('ArrowLeft');
      await number(3);
      await button('丝滑').click();
      await press('ArrowLeft');
      await number(2);
      assert.deepEqual(await capture(), before, 'presentation must not write the document or editor view');
      if (useF5) await press('Escape');
      else await button('退出').click();
      await button('播放').waitFor();
      await page.waitForTimeout(350);
      assert.equal(await selector.inputValue(), edited.activePageId, 'restore the original editor page');
      assert.deepEqual(await capture(), before, 'exit must restore the view and leave the document untouched');
    }
    assert.deepEqual(errors, []);
    console.log('PASS one-click page add, Play/F5 start at 1, two-way horizontal row crossing, boundaries, Esc, zero playback writes');
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
