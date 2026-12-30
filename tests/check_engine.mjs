import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';

const browser=await chromium.launch();
try {
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(3000);
  await page.route('**/*', route=>{
    const path=new URL(route.request().url()).pathname;
    if(!/^\/engine\/(?:[a-z]+\.(?:mjs|css|wasm|json))?$/.test(path)) return route.abort();
    return route.fulfill({path:resolve('docs',path.slice(1)+(path.endsWith('/')?'index.html':''))});
  });
  await page.goto('http://localhost/engine/');
  const press=key=>page.keyboard.press(key);
  const click=key=>page.click('[data-key="'+key+'"]');
  const read=id=>page.textContent('#'+id);
  async function checkScale(factor){
    const dimensions=await page.locator('.screen canvas').evaluate(c=>
      [c.width,c.height,c.clientWidth,c.clientHeight]);
    assert.deepEqual(dimensions,[160,144,160*factor,144*factor]);
  }
  await checkScale(3);
  async function checkShades(){
    const shades=await page.locator('.screen canvas').evaluate(canvas=>{
      const pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      const values=new Set();
      for(let i=0;i<pixels.length;i+=4){
        const [r,g,b,a]=pixels.subarray(i,i+4);
        if(r!==g || g!==b || a!==255) throw Error('Expected opaque monochrome pixels');
        values.add(r);
      }
      return [...values].sort((a,b)=>a-b);
    });
    assert.deepEqual(shades,[0,85,170,255]);
  }
  assert.equal(await read('bridge'),'未開通');
  await checkShades();
  const windowPixels=()=>page.locator('.screen canvas').evaluate(c=>{
    const image=c.getContext('2d').getImageData(0,100,160,44);
    return Array.from(image.data.filter((_,i)=>i%4===0));
  });
  const ground=await windowPixels();
  const switchTo=async id=>{
    const picture=()=>page.locator('.screen canvas').evaluate(c=>c.toDataURL());
    const before=await picture();
    await page.click('#'+id);
    assert.equal(await page.getAttribute('#'+id,'aria-pressed'),'true');
    assert.equal(await picture(),before);
    assert.equal(await read('warning'),'');
  };
  await switchTo('wasm');
  await click('pause');
  await press('a');
  await click('step');
  await click('step');
  await switchTo('js');
  const dialogue=await windowPixels();
  assert.deepEqual([...new Set(dialogue)].sort(),[0,255]);
  assert.match(await page.locator('.screen canvas').getAttribute('aria-label'),/ひがしの とうだい/);
  for(const y of [12,28]) {
    assert.ok(dialogue.slice(y*160+8,y*160+144).includes(255));
  }
  await click('step');
  assert.deepEqual(await windowPixels(),ground);
  assert.equal(await read('bridge'),'開通');
  await switchTo('wasm');
  await click('pause');
  await press('a');
  // The left rail of the bridge moves from x=120 to x=104 after one step.
  await press('ArrowRight');
  await page.waitForFunction(()=>{
    const ctx=document.querySelector('canvas').getContext('2d');
    return ctx.getImageData(104,72,1,1).data[0]===170 && ctx.getImageData(107,72,1,1).data[0]===0;
  });
  await checkShades();
  for(let i=1;i<19;i++) await press('ArrowRight');
  await checkShades();
  await click('up');
  await click('action');
  assert.equal(await read('state-light'),'点灯');
  await switchTo('js');
  await checkShades();
  await click('action');
  for(let i=0;i<19;i++) await press('ArrowLeft');
  await press('ArrowUp');
  await press('a');
  assert.match(await read('branch'),/PC 0 · HAS pass/);
  assert.match(await read('paths'),/0 → PC 1.*1 → PC 5/);
  if(process.env.FIELD_SCREENSHOT) await page.screenshot({path:process.env.FIELD_SCREENSHOT});
  await page.setViewportSize({width:1440,height:960});
  await checkScale(4);
  await page.setViewportSize({width:360,height:760});
  await checkScale(2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await click('reset');
  assert.equal(await read('state-pass'),'なし');
  assert.match(await read('paths'),/初回　未記録再訪　未記録/);
  assert.equal(await page.locator('#events tbody tr').count(),0);
  const view=name=>page.click('[data-view="'+name+'"]');
  await switchTo('wasm');
  await view('tiles');
  assert.equal(await page.locator('#atlas').evaluate(c=>c.width),128);
  await page.locator('#atlas').hover({position:{x:1,y:1}});
  assert.match(await read('cell'),/ID .00 · .8000/);
  await view('bg');
  assert.match(await read('cell'),/9800/);
  await view('win');
  assert.match(await read('stats'),/Window OFF/);
  await press('a');
  assert.match(await read('stats'),/WY 100/);
  assert.match(await read('cell'),/9C00/);
  await press('a');
  await press('a');
  await view('oam');
  assert.equal(await page.locator('#sprites .selected').count(),2);
  await page.locator('#line').focus();
  await press('Home');
  assert.equal(await page.locator('#sprites .selected').count(),0);
  await press('ArrowRight');
  assert.match(await read('usage'),/Y 1 ·/);
  assert.match(await read('pos'),/X 5/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await view('events');
  assert.ok(await page.isVisible('#bridge'));
  const download=page.waitForEvent('download');
  await page.click('#save');
  const data=JSON.parse(await (await download).createReadStream().then(async stream=>{
    let text='';
    for await(const chunk of stream) text+=chunk;
    return text;
  }));
  assert.match(await read('reachSummary'),/指摘なし/);
  data.maps.river.name='試験港';
  data.state.bridge='light';
  data.scripts.guard[1][1]='おはよう！';
  const open=()=>page.setInputFiles('#file',{name:'demo.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(data))});
  await open();
  await page.waitForFunction(()=>document.querySelector('#map').textContent==='試験港');
  await page.click('#reachSummary');
  assert.match(await read('issues'),/灯台守 に話しかけられません/);
  assert.match(await read('issues'),/guard · PC 5 · IF light/);
  await press('a');
  assert.match(await page.getAttribute('.screen canvas','aria-label'),/おはよう/);
  await switchTo('wasm');
  await switchTo('js');
  data.scripts.guard[0][2]=0;
  await open();
  await page.waitForFunction(()=>document.querySelector('#project').textContent.includes('読込失敗'));
  assert.match(await page.getAttribute('.screen canvas','aria-label'),/おはよう/);
  await page.click('#restore');
  assert.equal(await read('map'),'西岸の渡し場');
  await switchTo('wasm');
  await page.click('#shore');
  await page.waitForFunction(()=>document.querySelector('#project').textContent.includes('shore.json'));
  for(let i=0;i<3;i++) await press('a');
  for(const key of ['ArrowRight','ArrowRight','ArrowUp','a']) await press(key);
  assert.equal(await read('actor'),'船乗り');
  assert.match(await read('speech'),/船乗り/);
  await switchTo('js');
  await press('a');
  for(let i=0;i<8;i++) await press('ArrowRight');
  assert.equal(await read('map'),'白砂の浜');
  assert.equal(await read('actor'),'人物なし');
  await switchTo('wasm');
  await press('ArrowLeft');
  assert.equal(await read('map'),'西岸の渡し場');
  await page.click('#restore');
  await page.click('#seed');
  await page.waitForSelector('#state-seed');
  assert.equal(await read('title'),'星の花');
  assert.equal(await read('issues'),'');
  assert.equal(await page.locator('#state-pass').count(),0);
  await press('a');
  assert.equal(await read('state-seed'),'所持 × 1');
  assert.equal(await read('state-built'),'ON');
  assert.equal(await read('bridge'),'開通');
  await switchTo('js');
  await page.click('#restore');
  assert.equal(await read('state-pass'),'なし');
  let release;
  const wait=new Promise(resolve=>{release=resolve;});
  await page.route('**/ferry.wasm',async route=>{
    await wait;
    await route.fallback();
  },{times:1});
  await page.reload({waitUntil:'domcontentloaded'});
  assert.ok(await page.isDisabled('#wasm'));
  await press('a');
  assert.deepEqual(await windowPixels(),dialogue);
  release();
  await switchTo('wasm');
  await page.route('**/ferry.wasm',route=>route.abort());
  await page.reload();
  await page.waitForFunction(()=>document.querySelector('#warning').textContent.length>0);
  assert.ok(await page.isDisabled('#wasm'));
  await press('a');
  assert.match(await page.getAttribute('.screen canvas','aria-label'),/ひがしの とうだい/);
  assert.deepEqual(errors,[]);
  console.log('Field browser checks passed');
} finally {await browser.close();}
