const {chromium} = require('playwright'), assert = require('node:assert/strict'), fs=require('node:fs');
const dist = __dirname+'/dist/';
const empty=fs.readFileSync(dist+'blank.zhijian','utf8');
(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const page=await browser.newPage({viewport:{width:1250,height:850}});
  page.setDefaultTimeout(4500);
  try{
    let errors=[];
    page.on('pageerror',e=>{console.error(e.message,e.stack.slice(0,480)); errors.push(e.message)});
    page.on('console',msg=>{if(msg.type()==='error')console.log(msg.text().slice(0,210))});
    async function open(text,ro=false){
      await page.goto('about:blank');
      await page.addInitScript(({text,ro})=>{
        Object.defineProperty(window,"localStorage",{get(){throw Error("storage unavailable")}});
        const doc=window.doc={value:text,readOnly:ro,change(next){this.value=next;this.changes++},changes:0,flush:async()=>{doc.flushed++},flushed:0,onReplace(cb){window.replace=cb}};
        window.orca={document:{session:async(opts)=>{window.options=opts;return doc},getViewState:()=>null,setViewState:(state)=>{window.savedView=state}},files:{saveAs:async opts=>window.downloaded=opts.suggestedName}};
      },{text,ro});
      await page.goto('file://'+dist+'index.html');
      await page.waitForTimeout(440);
    }
    async function get(){return page.evaluate(()=>JSON.parse(doc.value).sketches)}
    const editor=page.locator('textarea[aria-label=文字]');
    // The caret blinks in the DOM, so only sample the underlying canvas.
    // Count blue handles anywhere in the test region and dark ink in the
    // text area below the hand-drawn rectangle. Ignore pale grid dots.
    async function canvasInk(){
      return page.locator('canvas[aria-label=画布]').evaluate(async canvas=>{
        await document.fonts.ready;
        await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        const scale=canvas.width/canvas.getBoundingClientRect().width;
        const {data,width}=canvas.getContext('2d').getImageData(
          350*scale,245*scale,710*scale,410*scale
        );
        const textStart=Math.floor((455-245)*scale)*width*4;
        let pixels=0;
        for(let i=0;i<data.length;i+=4){
          if((i>=textStart && data[i]<160) || data[i+2]-data[i]>8) pixels++;
        }
        return pixels;
      });
    }
    async function expectCaret(value){
      await page.waitForFunction(()=>document.activeElement?.matches('textarea[aria-label=文字]'));
      assert.equal(await editor.inputValue(),value);
      assert.equal(await canvasInk(),0,'Editing should hide selection handles, hover and canvas text');
      const state=await editor.evaluate(node=>{
        const css=getComputedStyle(node);
        return {
          hint:node.placeholder, collapsed:node.selectionStart===node.selectionEnd,
          visible:css.caretColor!=='transparent' && css.caretColor!=='rgba(0, 0, 0, 0)' && Number(css.opacity)>0,
          unwrapped:node.wrap==='off' || css.whiteSpace==='pre',
        };
      });
      assert.deepEqual(state,{hint:'',collapsed:true,visible:true,unwrapped:true});
    }
    await open(empty);

    await page.waitForSelector('canvas');
    assert.equal(await page.evaluate(()=>doc.changes),0);
    await page.keyboard.press('r');
    await page.mouse.move(400,300);await page.mouse.down();await page.mouse.move(620,440,{steps:18});await page.mouse.up();
    await page.waitForTimeout(250);
    assert.equal((await get())[0].elements[0].type,"rect");
    assert.ok(await page.evaluate(()=>doc.flushed > 0));
    await page.mouse.wheel(20, 30);
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(()=>doc.changes),1);
    await page.keyboard.press('t');
    assert.equal(await canvasInk(),0,'The text tool starts over blank paper');
    await page.mouse.click(710,500);
    await expectCaret('');
    await page.locator('textarea[aria-label=文字]').fill('纸间 · 中文 ABC');
    assert.equal((await get())[0].elements[1].text,"纸间 · 中文 ABC");
    await expectCaret('纸间 · 中文 ABC');
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.insertText('下一行');
    await expectCaret('纸间 · 中文 ABC\n下一行');
    await page.keyboard.press('Escape');
    assert.equal((await get())[0].elements.length,1);
    await page.keyboard.press('t');await page.mouse.click(600,525);
    await page.locator('textarea[aria-label=文字]').fill('你好，纸间');
    await editor.dispatchEvent('keydown',{key:'Enter',code:'Enter',isComposing:true,bubbles:true});
    await expectCaret('你好，纸间');
    await page.keyboard.press('Meta+Enter');await page.waitForTimeout(250);
    assert.equal((await get())[0].elements[1].text,"你好，纸间");
    assert.ok(await canvasInk()>0,'Committed text should return to the canvas');
    await page.keyboard.press('Enter');
    await expectCaret('你好，纸间');
    await page.mouse.move(500,410); // previously drawn rectangle, after panning
    await expectCaret('你好，纸间');
    await page.keyboard.press('Escape');
    assert.ok(await canvasInk()>0,'Escape restores the original text');
    await page.keyboard.press('v');
    await page.mouse.click(611,533);
    await page.keyboard.press('Enter');
    await expectCaret('你好，纸间');
    await editor.evaluate(el=>el.setSelectionRange(3,3));
    await page.keyboard.press('Enter');
    await expectCaret('你好，\n纸间');
    await page.keyboard.press('Enter');await page.keyboard.press('Shift+Enter');
    await expectCaret('你好，\n\n\n纸间');
    await page.mouse.click(1010,645);
    await editor.waitFor({state:'hidden'});
    await page.waitForTimeout(260);
    assert.equal((await get())[0].elements[1].text,'你好，\n\n\n纸间');
    console.log('V, IME guard, multiline input, selection and hover overlays OK');
    await page.getByRole("button",{name:"加一张",exact:true}).click();
    assert.equal((await get()).length,2);
    await page.locator('input[aria-label=草稿名称]:visible').fill("第二张");
    await page.waitForTimeout(300);
    assert.equal((await get())[0].name,'第二张');
    let encoded=await page.evaluate(()=>doc.value);
    console.log("pre reload",await page.evaluate(()=>({changes:doc.changes,flush:doc.flushed,view:window.savedView,fonts:document.fonts.size})));
    await page.reload();await page.waitForTimeout(450);
    await page.evaluate(text=>{doc.value=text;window.replace(text)},encoded);
    await page.waitForTimeout(450);
    assert.equal(await page.locator('input[aria-label=草稿名称]:visible').inputValue(),'第二张');
    assert.equal(await page.evaluate(()=>doc.changes),0);
    await page.getByRole("button",{name:"册页",exact:true}).first().click();
    await page.getByText("未命名草稿",{exact:true}).first().click();
    await page.waitForTimeout(500);
    assert.equal((await get())[1].elements[1].text,"你好，\n\n\n纸间");

    await page.getByRole("button",{name:"导出",exact:true}).first().click();
    await page.getByText("原稿 JSON",{exact:true}).click();
    await page.getByRole("button",{name:"选择导出位置…"}).click();
    assert.match(await page.evaluate(()=>window.downloaded), /\.json$/);
    await page.evaluate(()=>window.replace('{bad'));
    await page.waitForSelector('[role=alert]');
    assert.equal(await page.locator('canvas').count(),0);
    await page.evaluate(()=>{doc.readOnly=true;doc.changes=0;window.replace(doc.value)});
    await page.waitForTimeout(250);
    await page.keyboard.press('r');await page.mouse.click(550,370);
    assert.equal(await page.evaluate(()=>doc.changes),0);
    console.log('errors',errors);assert.equal(errors.length,0);
    console.log("passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
