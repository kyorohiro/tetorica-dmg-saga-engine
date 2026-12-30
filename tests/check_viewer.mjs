import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const root='/tetorica-dmg-saga-engine/';
    const file=url.pathname.slice(root.length)+(url.pathname.endsWith('/')?'index.html':'');
    if (url.host!=='localhost' || !url.pathname.startsWith(root) ||
        !/^(index\.html|viewer\/(index\.html|style\.css|[a-z]+\.mjs))$/.test(file))
      return route.abort();
    return route.fulfill({path:resolve('docs',file)});
  });
  await page.goto('http://localhost/tetorica-dmg-saga-engine/');
  const bridge = () => page.locator('canvas').evaluate(c=>c.getContext('2d').getImageData(256,160,1,1).data.join());
  const water=await bridge();
  await page.getByRole('button',{name:'開通後'}).click();
  assert.notEqual(await bridge(),water);
  await page.click('nav a:first-child');
  await page.waitForSelector('tbody tr');
  await page.click('#visits summary');
  assert.equal(await page.textContent('#visits .different dt'),'配置');
  await page.selectOption('#visits select','B');
  assert.equal(await page.textContent('#visits .different dt'),'会話分岐');
  await page.click('#reenter');
  assert.match(await page.textContent('#visits dl'),/3回目.*通行証を発行しました通行証を確認しました/);
  await page.click('#restartVisits');
  assert.match(await page.textContent('#visits dl'),/2回目/);
  await page.click('#visits summary');
  assert.equal(await page.inputValue('#controls input'),'1');
  for (const [state,message] of [['1','はしをわたれるよ'],['0','はしをなおしているよ']]) {
    await page.fill('#controls input',state);
    await page.selectOption('#player','0');
    await page.click('#talk');
    assert.ok((await page.textContent('#talkResult p')).includes(message));
    assert.equal(await page.locator('tbody tr.out').count(),state==='1'?0:1);
  }
  assert.deepEqual(errors,[]);
  await page.click('header a');
  await page.click('nav a:last-child');
  assert.ok(await page.isHidden('main'));
  await page.click('#demo');
  await page.waitForSelector('tbody tr');
  assert.equal(await page.inputValue('#controls input'),'0');
  if (!existsSync('w/roms/SaGa2.gb')) {
    console.log('Demo OK · local ROM skipped');
  } else {
    await checkLocalRom(page,errors);
  }
} finally {
  await browser.close();
}

async function checkLocalRom(page,errors) {
  await page.setInputFiles('#rom', 'w/roms/SaGa2.gb');
  await page.waitForSelector('nav button:nth-child(219)');
  assert.equal(await page.locator('nav button').count(),219);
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
  await page.click('#reset');
  for(const [map,n,label] of [['4A0A',11,/候補 11 → 12/],['5131',3,/配置なし/],['501B',6,/命令15の分岐が変化 · 0B:4A49/]]){
    await page.fill('#filter',map);
    await page.click('nav button');
    await page.click('tbody tr:nth-child('+n+') button');
    await page.selectOption('#player','0');
    await page.click('#talk');
    await page.click('.revisit summary');
    assert.match(await page.textContent('.revisit summary'),label);
    if(n===6) assert.match(await page.textContent('.revisit'),/状態 04 = 0 · 範囲内.*状態 04 = 1 · 範囲外/s);
  }
  await page.fill('#filter','55BA');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(12) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.click('.revisit summary');
  assert.match(await page.textContent('.revisit'),/0A:5F5E.*秘宝の合計.*47個と仮定 → 0A:5F60.*48個と仮定 → 0A:5F64/s);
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
      assert.ok(await page.isVisible('#talkResult p'));
      assert.ok(await page.isHidden('#talkResult ol'));
      await page.click('#talkResult summary');
      assert.ok(await page.isVisible('#talkResult ol'));
      assert.match(await page.textContent('#talkResult ol'),value===0 ? /範囲内.*0A:51CB.*FFB0 ← .08.*0A:51CE.*文字出力.*5779.*復帰 → 0A:51DB.*入力待ち.*0A:5202.*0A 03.*C2E0.*秘宝取得の通知 01:02 → 0A:4237.*0A:423F.*秘宝名 C71D = 03 → 0F:6E58.*復帰 → 0A:5205.*0A:5205.*入力待ち/ : /範囲外.*0A:5249.*0A:5250.*文字出力.*526E.*2行進む.*5281.*Bit 81.*0F:4BC0.*復帰 → 0A:5283.*0B:4A53.*終了/);
    }
  }
  for (const [map,paths] of [['4977',['4480','4484']],['48D5',['441E']]]) {
    await page.fill('#filter',map);
    await page.click('nav button');
    await page.click('tbody tr:first-child button');
    await page.selectOption('#player','0');
    for (const [index,pc] of paths.entries()) {
      await page.click('#talk');
      const actions=page.locator('#talkResult button:visible');
      assert.equal(await actions.count(),paths.length,await page.textContent('#talkResult'));
      await actions.nth(index).click();
      assert.ok((await page.textContent('#talkResult ol')).includes('0A:'+pc));
      await page.getByRole('button',{name:'前の分岐に戻る'}).click();
      assert.equal(await actions.count(),paths.length);
    }
  }
  await page.fill('#filter','4C51');
  await page.click('nav button');
  await page.click('tbody tr:first-child button');
  await page.selectOption('#player','2');
  await page.click('#talk');
  for (const [value,pc] of [['14','541C'],['15','5420']]) {
    await page.fill('#talkResult form input',value);
    await page.click('#talkResult form button');
    assert.ok((await page.textContent('#talkResult ol')).includes('0B:'+pc));
    await page.getByRole('button',{name:'前の分岐に戻る'}).click();
  }
  for (const [map,row,side,paths] of [
    ['486B',3,'0',['0A:43B2','0A:43AE']],
    ['5FC9',1,'2',['0B:600D','0B:6009']]
  ]) {
    await page.fill('#filter',map);
    await page.click('nav button');
    await page.click('tbody tr:nth-child('+row+') button');
    await page.selectOption('#player',side);
    await page.click('#talk');
    for (const [index,pc] of paths.entries()) {
      if (map==='486B') {
        await page.locator('#talkResult button').nth(index).click();
      } else {
        assert.match(await page.textContent('#talkResult form'),/C2A1/);
        await page.fill('#talkResult form input',String(index));
        await page.click('#talkResult form button');
      }
      assert.ok((await page.textContent('#talkResult ol')).includes(pc));
      await page.getByRole('button',{name:'前の分岐に戻る'}).click();
    }
  }
  await page.fill('#filter','0E:10');
  await page.click('nav button');
  assert.equal(await page.textContent('#map'),'07:4807');
  assert.match(await page.textContent('#refs'),/0E:10.*0E:11.*0E:12/);
  await page.fill('#filter','0E:07');
  await page.click('nav button');
  assert.equal(await page.textContent('#map'),'07:65D8');
  assert.match(await page.textContent('#refs'),/0E:07.*0E:08/);
  await page.fill('#filter','5910');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(4) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  assert.match(await page.textContent('#talkResult ol'),/F6 33 00.*NPC 枠 1.*右へ3歩.*52C7/);
  await page.fill('#filter','4FC6');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(2) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  assert.match(await page.textContent('.transfer summary'),/05:B0 → 07:4A0A · .18, 13. 上向き · NPC 1件/);
  await page.click('.transfer summary');
  await page.waitForSelector('.transfer canvas');
  assert.equal(await page.locator('.mapPair canvas').count(),2);
  assert.match(await page.textContent('.mapPair'),/07:4FC6.*26, 16.*07:4A0A.*18, 13/);
  await page.click('.transfer button');
  assert.match(await page.textContent('#savedPosition'),/C6 4F 1A 11/);
  assert.match(await page.textContent('.transfer'),/枠 1 · 候補/);
  await page.click('.transfer summary');
  assert.equal(await page.textContent('#map'),'07:4FC6');
  assert.equal(await page.inputValue('#player'),'0');
  await page.fill('#filter','4F5A');
  await page.click('nav button');
  await page.click('tbody tr:first-child button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  assert.match(await page.textContent('.transfer summary'),/06:FF → 07:4FC6 · .26, 17. 下向き/);
  await page.click('.transfer summary');
  await page.waitForSelector('.transfer canvas');
  await page.click('#clearReturn');
  await page.click('#talk');
  assert.match(await page.textContent('#talkResult'),/保存位置 C316（移動前の記録が必要）/);
  assert.equal(await page.locator('.transfer').count(),0);
  await page.fill('#filter','4F3B');
  await page.click('nav button');
  await page.click('#links summary');
  await page.selectOption('#exit',{label:'(27, 30) · 05:7F → 07:4F5A'});
  assert.match(await page.getAttribute('#entrance','d'),/^M27 30/);
  await page.click('#follow');
  assert.equal(await page.textContent('#map'),'07:4F5A');
  await page.click('tbody tr:first-child button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  assert.match(await page.textContent('.transfer summary'),/06:FF → 07:4F3B · .27, 31. 下向き/);
  await page.click('#clearReturn');
  await page.fill('#filter','5321');
  await page.click('nav button');
  await page.selectOption('#exit','6');
  const progress=page.locator('#controls label').filter({hasText:'状態 06'}).locator('input');
  await progress.fill('2');
  assert.match(await page.textContent('#exit option:checked'),/00:57 → 05:E5 → 07:52FB/);
  await progress.fill('3');
  assert.match(await page.textContent('#exit option:checked'),/00:57 → 05:EC → 07:5444/);
  assert.match(await page.textContent('#linkInfo'),/0B:5615.*範囲外.*561C/);
  await page.click('#follow');
  assert.equal(await page.textContent('#map'),'07:5444');
  assert.doesNotMatch(await page.textContent('#links summary'),/表外/);
  await progress.fill('2');
  assert.match(await page.textContent('#links summary'),/表外 3件/);
  await page.click('#reset');
  await page.fill('#filter','541F');
  await page.click('nav button');
  await progress.fill('2');
  await page.click('tbody tr:first-child button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  const transfer=page.locator('.transfer').filter({hasText:'05:73'});
  await transfer.locator('summary').click();
  await transfer.getByText('移動時の状態',{exact:false}).click();
  assert.equal(await page.textContent('#map'),'07:54F7');
  assert.equal(await page.locator('#exit option').count(),5);
  const surface=page.locator('.surface svg');
  const size=await surface.boundingBox();
  await surface.click({position:{x:size.width*45.5/64,y:size.height*10.5/64}});
  assert.match(await page.textContent('#inspect'),/45, 10.*属性 .C0.*表 #0 → 05:4E.*正面から A.*E0 未満/);
  assert.equal(await page.locator('#inspect details').count(),0);
  await surface.click({position:{x:size.width*44.5/64,y:size.height*3.5/64}});
  await page.click('#inspect summary');
  assert.match(await page.textContent('#inspect details'),/下 .*属性 .31.*現在地を保存.*上 .*属性 .03.*下位2ビット.*左 .*右 /);
  await page.selectOption('#exit','attr-45-10');
  assert.match(await page.textContent('#linkInfo'),/表 #0.*属性 .C0/);
  await page.click('#follow');
  assert.equal(await page.textContent('#map'),'07:54A2');
  assert.equal(await page.getAttribute('#inspected','d'),'');
  assert.equal(await progress.inputValue(),'3');
  await page.click('tbody tr:first-child button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.getByText('敗北時の流れを見る').first().click();
  const defeat=page.locator('#talkResult details').filter({hasText:'敗北時の流れを見る'});
  await defeat.getByText('初回（C2A1').click();
  assert.match(await defeat.textContent(),/9E.*21, 37.*C45C.*54A2.*7D96.*21, 29/);
  await defeat.getByText('再戦済み（C2A1').click();
  assert.match(await defeat.textContent(),/9F.*21, 29.*781D/);
  await page.getByText('戦闘から復帰と仮定').click();
  assert.match(await page.textContent('#talkResult ol'),/直前の戦闘.*状態 06 = 3 → 4/);
  assert.equal(await progress.inputValue(),'3');
  await page.getByRole('button',{name:'終了時の状態・Bit'}).click();
  assert.equal(await progress.inputValue(),'4');
  await page.click('#reset');
  await page.fill('#filter','5A5E');
  await page.click('nav button');
  await page.click('#race summary');
  const fastest=page.locator('#raceRows div').first();
  assert.match(await fastest.innerText(),/8 px.*2回.*[$]06 → [$]86.*秘宝 03 → 01 → 02 → 03 · 計63個/);
  await page.getByLabel('状態 14',{exact:true}).fill('2');
  assert.match(await fastest.innerText(),/— → [$]86.*秘宝 — → 01 → 02 → 03[+]01 · 計63個/);
  await page.click('#reset');
  await page.click('#race summary');
  await page.fill('#filter','4800');
  await page.click('nav button');
  await page.click('#fieldScripts summary');
  await page.click('#fieldScripts .mode button');
  await page.getByText('仲間3人の作成完了と仮定').click();
  assert.match(await page.textContent('#fieldResult ol'),/0B:4696.*0A:7B27/);
  await page.locator('#fieldResult').getByText('一致あり（続行）').click();
  assert.match(await page.textContent('#fieldResult'),/06:CF → 07:4833/);
  await page.click('#fieldScripts summary');
  await page.fill('#filter','486B');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(3) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.locator('#talkResult').getByText('一致なし（4バイト飛ばす）').click();
  assert.match(await page.textContent('#talkResult ol'),/0A:43BE.*0B 1D.*満杯.*0C:7E9D.*通知 01:07.*0A:4287.*C71D = 1D.*0F:6728.*0A:43C1/);
  await page.fill('#filter','4CC9');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(2) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.getByRole('button',{name:'はい（0 で続行）',exact:true}).click();
  assert.match(await page.textContent('#talkResult ol'),/Bit A9 をクリア.*Bit AA をクリア.*Bit AB をクリア/);
  await page.fill('#filter','5366');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(3) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.getByRole('button',{name:'いいえ（1 で4バイト飛ばす）'}).click();
  assert.match(await page.textContent('#talkResult form'),/FFB0.*9 と異なる/);
  await page.fill('#talkResult form input','9');
  await page.click('#talkResult form button');
  assert.match(await page.textContent('#talkResult ol'),/0B:474C/);
  await page.click('#talk');
  await page.getByRole('button',{name:'はい（0 で続行）',exact:true}).click();
  assert.match(await page.textContent('#talkResult form'),/FF8C/);
  assert.equal(await page.locator('#talkResult form select option').count(),18);
  assert.match(await page.textContent('#talkResult option[value="7"]'),/^7 · .+ → \$09$/);
  await page.selectOption('#talkResult form select','7');
  await page.click('#talkResult form button');
  assert.match(await page.textContent('#talkResult ol'),/0F:7AF5.*C31A に \$09/);
  assert.equal(await page.inputValue('#talkResult form input'),'9');
  await page.click('#talkResult form button');
  assert.match(await page.textContent('#talkResult ol'),/0B:474C/);
  await page.click('#talk');
  await page.getByRole('button',{name:'はい（0 で続行）',exact:true}).click();
  await page.selectOption('#talkResult form select','255');
  await page.click('#talkResult form button');
  assert.match(await page.textContent('#talkResult ol'),/FFB0 と C31A を保持/);
  assert.equal(await page.inputValue('#talkResult form input'),'');
  await page.fill('#filter','59E8');
  await page.click('nav button');
  await page.click('tbody tr:nth-child(3) button');
  await page.selectOption('#player','0');
  await page.click('#talk');
  await page.getByRole('button',{name:'はい（0 で続行）',exact:true}).click();
  assert.match(await page.textContent('#talkResult ol'),/1000 ケロ.*乗車枠 1.*C2A9.*07:44B4/);
  assert.match(await page.textContent('#talkResult'),/07:5A5E/);
  await page.fill('#filter','4807');
  await page.click('nav button');
  await page.uncheck('#npc');
  await page.uncheck('#gridToggle');
  await page.check('#mono');
  assert.ok(await page.isHidden('#gridOverlay'));
  const gray = () => page.locator('#terrain').evaluate(c=>{
    const data=c.getContext('2d').getImageData(44*16,19*16,16,16).data;
    return data[0]===255 && data[1]===255 && data[2]===255;
  });
  assert.ok(await gray());
  await page.uncheck('#mono');
  await page.check('#gridToggle');
  assert.ok(await page.isVisible('#gridOverlay'));
  assert.ok(!await gray());
  for(const [address,label,rule] of [
    ['4AA2','アイテム',/初期使用回数 40回.*装備 20回 → すぐ外すと10回.*16枠/],['4F06','秘宝',/満杯でも/],['4AB5','空の宝箱',/中身なし/]
  ]){
    await page.fill('#filter',address);
    await page.click('nav button');
    const info=page.locator('#pickup');
    assert.ok(await info.isVisible());
    assert.match(await info.textContent(),rule);
    assert.ok((await page.locator('tbody tr').first().textContent()).includes(label));
    assert.match(await info.textContent(),/未開封/);
    await page.locator('#controls input[type=checkbox]').first().check();
    assert.match(await info.textContent(),/再配置されません/);
  }
  await page.fill('#filter','59E8');
  await page.click('nav button');
  assert.ok(await page.isHidden('#pickup'));
  assert.deepEqual(errors,[]);
  console.log('Viewer OK');
}
