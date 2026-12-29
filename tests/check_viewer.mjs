import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname.slice(1);
    if (url.host !== 'localhost' || !['index.html','style.css','maps.mjs','sprites.mjs','movement.mjs','dialogue.mjs','app.mjs','terrain.mjs','trace.mjs'].includes(file))
      return route.abort();
    return route.fulfill({path:resolve('viewer',file)});
  });
  await page.goto('http://localhost/index.html');
  await page.setInputFiles('#rom', 'w/roms/SaGa2.gb');
  await page.waitForSelector('tbody tr');
  assert.equal(await page.locator('nav button').count(),212);
  assert.equal(await page.locator('circle').count(),18);
  const pixels = () => page.locator('#terrain').evaluate(c => {
    const data = c.getContext('2d').getImageData(0,0,1024,1024).data;
    return new Set(new Uint32Array(data.buffer)).size;
  });
  assert.equal(await pixels(),4);
  await page.selectOption('#layer','off');
  assert.equal(await page.locator('#terrain').isVisible(),false);
  await page.selectOption('#layer','32');
  await page.check('#zoom');
  await page.uncheck('#npc');
  assert.equal(await page.locator('#points').isVisible(), false);
  assert.equal(await page.isVisible('#actors'),false);
  await page.check('#npc');
  assert.ok(await page.locator('#actors').evaluate(c=>c.getContext('2d').getImageData(0,0,1024,1024).data.some(Boolean)));
  await page.uncheck('#sprites');
  assert.equal(await page.isVisible('#actors'),false);
  await page.check('#sprites');
  assert.match(await page.textContent('#graphic'), /画像枠 .*タイル/);
  await page.selectOption('#layer','0');
  const slot = n => page.locator('tbody tr').nth(n-1).locator('td').nth(3).textContent();
  assert.equal(await slot(18),'16');
  await page.fill('#controls input','14');
  assert.equal(await slot(18),'枠上限');
  await page.click('#reset');
  assert.equal(await slot(5),'条件外');
  await page.fill('#filter','06:FE');
  await page.click('nav button');
  assert.equal(await page.locator('circle').count(),0);
  await page.fill('#filter','05:FA');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(4) button');
  assert.match(await page.textContent('#detail'),/候補 4/);
  await page.click('#walk summary');
  assert.equal(await page.locator('#routes button').count(),4);
  await page.click('#routes button:nth-child(3)');
  assert.equal(await page.locator('#direction').evaluate(e=>e.selectedIndex),2);
  assert.match(await page.textContent('#route'),/足元 .*マスク .*自動移動/);
  await page.fill('#phase','16');
  assert.match(await page.textContent('#walkState'), /C100/);
  await page.selectOption('#direction','下');
  await page.fill('#walkStep','16');
  assert.match(await page.textContent('#walkState'), /補正 \(0, 16\)/);
  await page.click('#walkPlay');
  await page.waitForFunction(()=>document.querySelector('#walkStep').value==='17');
  assert.match(await page.textContent('#walkState'), /補正 \(0, 0\)/);
  await page.click('#walkReset');
  assert.equal(await page.inputValue('#walkStep'),'0');
  await page.click('#drawing');
  await page.click('#start');
  assert.equal(await page.locator('#prev').isDisabled(),true);
  await page.click('#step');
  assert.match(await page.textContent('#progress'),/全面/);
  await page.click('#prev');
  await page.click('#play');
  await page.waitForFunction(()=>Number(document.querySelector('#seek').value)>=2);
  await page.click('#play');
  await page.click('#listing button:nth-child(3)');
  assert.equal(await page.inputValue('#seek'),'3');
  await page.click('#finish');
  assert.equal(await page.locator('#step').isDisabled(),true);
  await page.fill('#filter','4807');
  await page.click('nav button');
  assert.match(await page.textContent('#progress'),/打ち切り/);
  const before = Number(await page.inputValue('#seek'));
  await page.getByLabel('状態 01').fill('9');
  assert.ok(Number(await page.inputValue('#seek'))>before);
  await page.click('#start');
  await page.click('#placements');
  assert.equal(await page.locator('#trace').isVisible(),false);
  await page.click('#drawing');
  for (const width of [390,900,1280]) {
    await page.setViewportSize({width,height:760});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  }
  await page.click('#placements');
  await page.click('#reset');
  await page.fill('#filter','4833');
  await page.click('nav button');
  assert.match(await page.textContent('#routes'),/下 · 通行可上 · 属性不一致/);
  await page.selectOption('#direction','下');
  await page.fill('#walkStep','1');
  assert.match(await page.textContent('#occupancy'),/出発マス 空き → 移動先 このNPC/);
  await page.selectOption('#player','0');
  assert.equal(await page.inputValue('#walkStep'),'0');
  assert.match(await page.textContent('#route'),/自動移動 不可/);
  await page.fill('#walkStep','16');
  assert.match(await page.textContent('#occupancy'),/出発マス このNPC → 移動先 プレイヤー/);
  await page.click('#talk');
  assert.equal(await page.inputValue('#walkStep'),'0');
  assert.match(await page.textContent('#talkResult'),/0A:4010 → 入口 0A:4293/);
  await page.selectOption('#player','1');
  await page.click('#talk');
  assert.equal(await page.inputValue('#direction'),'上');
  assert.match(await page.textContent('#talkResult'),/下 → 上.*0A:4293/);
  await page.fill('#filter','4E63');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(3) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  assert.match(await page.textContent('#talkResult'),/地形マスク不一致/);
  await page.fill('#filter','4BA8');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(2) button');
  assert.equal(await page.inputValue('#player'),'');
  assert.ok(await page.isDisabled('#talk'));
  assert.ok(await page.isHidden('#talkResult'));
  assert.ok(await page.locator('#player option[value="3"]').evaluate(el=>el.disabled));
  assert.match(await page.textContent('#routes'),/右 · 候補 3 が占有/);
  await page.fill('#filter','501B');
  await page.click('nav button');
  for (const value of [0,1,2]) {
    await page.locator('#controls label').filter({hasText:'状態 04'}).locator('input').fill(String(value));
    await page.click('tbody tr:nth-child(5) button');
    await page.selectOption('#player','2');
    if (value===2) {
      assert.ok(await page.isDisabled('#talk'));
      assert.match(await page.textContent('#detail'),/条件外/);
    } else {
      await page.click('#talk');
      assert.match(await page.textContent('#talkResult'),value===0 ? /範囲内.*0A:51CB/ : /範囲外.*0A:5249/);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Viewer OK');
} finally {
  await browser.close();
}
