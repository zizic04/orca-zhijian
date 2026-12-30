// Run after building dist/. Only the temporary browser context holds the test drawing.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright");

async function check(page) {
  const blank = readFileSync(__dirname + "/dist/blank.zhijian", "utf8");
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(5000);
  await page.addInitScript(text => {
    const session = {
      value: text, readOnly: false,
      change(next) { this.value = next; },
      async flush() {},
      onReplace(listener) { window.replaceInk = listener; },
    };
    window.inkDoc = session;
    window.orca = { document: { session: async () => session, getViewState: () => null, setViewState() {} } };
  }, blank);
  await page.goto(pathToFileURL(__dirname + "/dist/index.html").href);
  const canvas = page.locator('canvas[aria-label="画布"]');
  await canvas.waitFor();
  const paint = () => page.evaluate(() =>
    new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
  const elements = () => page.evaluate(() => JSON.parse(window.inkDoc.value).sketches[0].elements);
  const tool = label => page.locator('nav[aria-label="工具"] button[aria-label="' + label + '"]:visible').first();
  const mode = label => page.locator('button[aria-label="' + label + '"]:visible').first();
  const pressed = async btn => {
    await paint();
    assert.equal(await btn.getAttribute("aria-pressed"), "true");
  };
  const { mouse, keyboard } = page;
  const undo = async () => { await keyboard.press("ControlOrMeta+z"); await paint(); };
  const move = (x, y, steps = 8) => mouse.move(x, y, { steps });
  const darkPixels = (x, y, width, height) => canvas.evaluate((c, rect) => {
    const { data } = c.getContext("2d").getImageData(...rect);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] < 175) count++;
    return count;
  }, [x,y,width,height]);

  await keyboard.press("p");
  await pressed(tool("随手"));
  // Warm the readback path before comparing two frames so a GPU-to-CPU
  // transition does not look like a stroke change.
  await darkPixels(0,0,1,1);
  await darkPixels(0,0,1,1);
  await mouse.move(380,280);
  await mouse.down();
  for (const [x,y] of [[445,250],[550,300],[650,275],[730,305],[810,245],[930,280]]) {
    await move(x,y);
  }
  await paint();
  await canvas.evaluate(c => {
    window.beforeLift = c.getContext("2d").getImageData(350,210,640,130);
  });
  await mouse.up();
  await paint();
  const diff = await canvas.evaluate(c => {
    const before = window.beforeLift;
    const after = c.getContext("2d").getImageData(350,210,before.width,before.height);
    let changed = 0, ink = 0;
    for (let i = 0; i < before.data.length; i += 4) {
      const x = 350 + i / 4 % before.width, y = 210 + Math.floor(i / 4 / before.width);
      if ((x-930)**2 + (y-280)**2 <= 12**2) continue; // brush cursor, not ink
      if (before.data[i] < 175) ink++;
      if (Math.abs(before.data[i] - after.data[i]) > 12) changed++;
    }
    return { ink, changed };
  });
  assert.ok(diff.ink > 100, "Live ink should appear before pointerup");
  assert.equal(diff.changed, 0, "Lifting the pen must not reshape the preview");
  await pressed(tool("随手"));

  await mouse.move(380,410);
  await mouse.down();
  await move(930,410,42);
  await mouse.up();
  await mouse.click(970,445);
  await mouse.move(1020,490);
  await pressed(tool("随手"));
  const strokes = await elements();
  assert.deepEqual(strokes.map(s => s.type), ["draw","draw","draw"]);
  assert.ok(await darkPixels(965,440,10,10), "A single tap should leave a visible dot");
  assert.equal(await canvas.evaluate(c => {
    const { data } = c.getContext("2d").getImageData(330,190,700,295);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i+2] - data[i] > 12) return true;
    }
    return false;
  }), false, "Continuous pen strokes should not show blue handles");

  // Real down/up plus coalesced pointer batches give one continuous stroke
  // beyond both historical 4,000- and 8,000-point caps in a few frames.
  await mouse.move(380,500);
  await canvas.evaluate(c => {
    c.addEventListener("pointerdown", e => { window.penId = e.pointerId; }, {once:true});
  });
  await mouse.down();
  await canvas.evaluate(c => {
    for (let row = 0; row < 18; row++) {
      const samples = Array.from({length:501}, (_, i) => ({
        clientX: 380 + (row % 2 ? 500-i : i), clientY: 500 + 12*row, pressure: 0.5
      }));
      const move = new PointerEvent("pointermove", {
        ...samples.at(-1), pointerId: window.penId, pointerType:"mouse", buttons:1, bubbles:true,
      });
      Object.defineProperty(move, "getCoalescedEvents", {value: () => samples});
      c.dispatchEvent(move);
    }
  });
  await mouse.move(380,704);
  await mouse.up();
  await mouse.move(1050,715);
  await pressed(tool("随手"));
  const long = (await elements())[3];
  assert.equal(long.type,"draw");
  // Check the last turn as well as the endpoint. A truncated line with the
  // release coordinate appended must not pass.
  const start = long.points[0];
  assert.ok(long.points.some(p => p.x-start.x > 480 && p.y-start.y > 191), "Missing the last long-stroke turn");
  assert.ok(Math.abs(long.points.at(-1).y-start.y-204) < 2);
  assert.ok(await darkPixels(680,700,60,9), "Final row of the long stroke should render");
  await undo();
  assert.deepEqual(await elements(),strokes);
  console.log("Continuous strokes, taps, pen lift and >8,000 samples OK");

  await keyboard.press("e");
  await pressed(tool("橡皮"));
  await pressed(mode("整物件"));
  await mode("局部擦").waitFor();
  // Mark two strokes, then retrace only the second with Alt held.
  await mouse.move(650,215);
  await mouse.down();
  await move(650,470,32);
  await paint();
  assert.deepEqual(await elements(),strokes,"Do not persist marked strokes before pointerup");
  await keyboard.down("Alt");
  await move(650,345,18);
  await mouse.up();
  await keyboard.up("Alt");
  await pressed(tool("橡皮"));
  assert.deepEqual(await elements(),strokes.slice(1),"Alt must rescue only the retraced stroke");
  await undo();
  assert.deepEqual(await elements(),strokes,"Undo should restore the entire drag in one step");

  await mode("局部擦").click();
  await pressed(mode("局部擦"));
  await mouse.move(650,355);
  await mouse.down();
  await move(650,465,12);
  await mouse.up();
  await mouse.move(1045,480);
  await pressed(tool("橡皮"));
  const cut = await elements();
  assert.equal(cut.length,4);
  for (const untouched of [strokes[0],strokes[2]]) {
    assert.deepEqual(cut.find(s => s.id===untouched.id),untouched);
  }
  const fragments = cut.filter(s => s.id!==strokes[0].id && s.id!==strokes[2].id);
  assert.deepEqual(fragments.map(s => s.type),["draw","draw"]);
  assert.notEqual(fragments[0].id,fragments[1].id);
  const ranges = fragments.map(s => s.points.map(p => p.x)).sort((a,b) => a[0]-b[0]);
  const mid = strokes[1].points[0].x + 270;
  assert.ok(Math.max(...ranges[0]) < mid && Math.min(...ranges[1]) > mid,"Each side must remain separate");
  assert.equal(await darkPixels(648,405,4,10),0);
  assert.ok(await darkPixels(460,405,50,10));
  assert.ok(await darkPixels(810,405,50,10));
  await undo();
  assert.deepEqual(await elements(),strokes,"Undo should restore the original uncut stroke");
  assert.deepEqual(errors,[]);
  console.log("Whole-object erase, Alt rescue, local split and single-step undo OK");
}

(async () => {
  const browser = await chromium.launch({channel:"chrome",headless:true});
  try {
    await check(await browser.newPage({viewport:{width:1250,height:850},deviceScaleFactor:1}));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode=1; });
