import {textRun} from './text.mjs';
import {pickup} from './pickup.mjs';
import {raceComparison,raceMaps} from './race.mjs';
import {revisit,revisitView} from './revisit.mjs';
import {showVisits} from './visits.mjs';
import {crossing} from './demo.mjs';
import {spriteParts, drawSprite, walkState} from './sprites.mjs';
import {dialogue, dialogueBlocks, dialogueLimit, musicChoices, terrainBranch} from './dialogue.mjs';
import {traceView} from "./trace.mjs";
import {applyStep,flagCount, evaluate, exits, attributeExits, inspectCell, transfers, hex} from './maps.mjs';

import {importProject} from '../reference/project.mjs';
import {projectPanel} from './panel.mjs';
const $ = selector => document.querySelector(selector);
const values = new Uint8Array(32), bits = new Uint8Array(flagCount);
import {dismountOptions, movementOptions, occupancy, interaction, scriptEntry} from './movement.mjs';
import {commands, drawTiles, render as paintMap} from './terrain.mjs';
let rom, maps, current, selected, terrain, inspected;
const panel=projectPanel({selectMap, previewScript, current:()=>current});
const trace = traceView(values, terrainView);
function terrainView() {
  const canvas = $('#terrain');
  canvas.hidden = $('#layer').value === 'off';
  const cells = trace.cells();
  if (!canvas.hidden) paintMap(canvas, rom, terrain, cells, Number($('#layer').value), $('#mono').checked);
  $('#tile').textContent = '地形 $'+hex(terrain.offset)+' · タイルセット $'+hex(terrain.set);
}
$('#layer').onchange = terrainView;
$('#mono').onchange = terrainView;
$('#gridToggle').onchange = e => { $('#gridOverlay').style.display = e.target.checked ? '' : 'none'; };
function layers() {
  $('#points').style.display = $('#npc').checked ? '' : 'none';
  $('#actors').hidden = !$('#npc').checked || !$('#sprites').checked;
}
$('#npc').onchange = layers;
$('#sprites').onchange = () => { layers(); render(); };
$('#zoom').onchange = () => $('.surface').classList.toggle('large', $('#zoom').checked);
const conditionText = c => 'bit' in c ? '配置Bit '+hex(c.bit)+' = 0'
  : c.min === 0 && c.max === 15 ? '常時' : '状態 '+hex(c.id)+' ∈ '+c.min+'–'+c.max;

$('#open').onclick = () => $('#rom').click();
$('#rom').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  $('#demo').disabled = $('#open').disabled = true;
  try {
    if (panel.confirmReplace()) load(await importProject(file));
  } catch (error) {
    $('#status').textContent = error.message;
  } finally {
    $('#demo').disabled = $('#open').disabled = false;
  }
};

function list() {
  const query = $('#filter').value.trim().toUpperCase();
  const visible = maps.filter(m => [hex(m.address), ...m.refs].some(s => s.includes(query)));
  $('#total').textContent = visible.length+' / '+maps.length;
  $('nav').replaceChildren(...visible.map(m => {
    const b = document.createElement('button');
    b.textContent = hex(m.address)+'.json';
    b.append(document.createTextNode('   '+m.rows.length+' 件'));
    b.classList.toggle('active', m === current);
    b.onclick = () => selectMap(m);
    return b;
  }));
}
$('#filter').oninput = list;
$('#reset').onclick = () => {
  setReturn();
  values.fill(0);
  bits.fill(0);
  selectMap(current);
};

function selectMap(m) {
  if (current !== m) { $('.viewport').scrollTo(0,0); $('#exit').selectedIndex=-1; }
  if (current !== m) inspected=null;
  current = m;
  terrain = commands(rom,m.address);
  trace.load(terrain, rom);
  selected = 1;
  list();
  panel.onMap();
  $('#map').textContent = '07:'+hex(m.address);
  $('#refs').textContent = '移動先　'+m.refs.join('　');
  $('#mapImages summary').textContent=m.enabled
    ? 'NPC 画像 · マップ専用 '+m.images.length+' 枚 · '+m.images.length*256+' バイト'
    : 'NPC 画像 · 初期配置なし';
  $('#mapImages div').replaceChildren();
  if(m.enabled){
    $('#mapImages div').append('画像番号列 07:'+hex(m.imageAddress));
    m.images.forEach((image,i)=>{
      const line=document.createElement('div');
      line.textContent='画像枠 '+(i+1)+' · $'+hex(image)+' → VRAM $'+hex(0x8100+i*256);
      $('#mapImages div').append(line);
    });
    const shared=m.rows.filter(r=>r.imageSlot===7).length;
    if(shared){
      const line=document.createElement('div');
      line.textContent='共通枠 7 · $3F → VRAM $8700（配置候補 '+shared+' 件）';
      $('#mapImages div').append(line);
    }
  }else $('#mapImages div').textContent='初期配置フラグが OFF のため、画像番号列と配置候補を読み取りません。';
  $('#controls').replaceChildren();
  const seen = new Set();
  const checks = [];
  const stage=raceMaps.indexOf(m.address);
  $('#race').hidden=stage<0 && m.address!==0x59e8;
  if (stage>=0) checks.push({id:0x14+stage});
  for (const r of m.rows) {
    const entry=scriptEntry(rom,r.type,r.event);
    if (entry.kind!=='script') continue;
    const offset=(entry.bank-1)*0x4000+entry.pc;
    if (rom[offset]===0x15 && entry.pc<=0x7ffd) checks.push({id:rom[offset+1]&31});
  }
  for (const entry of m.entries) {
    const branch=terrainBranch(rom,entry,values);
    if (branch) checks.push({id:branch.check.id});
  }
  for (const c of [...m.rows.map(r=>r.condition), ...terrain.ops.filter(o=>o.op===10), ...checks]) {
    const bit = 'bit' in c;
    const key = bit ? c.bit : c.id;
    const name = (bit ? '配置Bit ' : '状態 ')+hex(key);
    if (seen.has(name) || conditionText(c) === '常時') continue;
    seen.add(name);
    const label = document.createElement('label');
    const input = document.createElement('input');
    if (bit) {
      input.type = 'checkbox';
      input.checked = Boolean(bits[key]);
    } else {
      Object.assign(input, {type:'number', min:0, max:15, value:values[key]});
    }
    input.oninput = () => {
      if (bit) bits[key] = Number(input.checked);
      else if (input.validity.valid && input.value !== '') values[key] = input.valueAsNumber;
      else return;
      render();
    };
    input.onchange = () => { if (!bit) input.value = values[key]; };
    label.append(name+' ', input);
    $('#controls').append(label);
  }
  if (!seen.size) $('#controls').textContent = '可変条件なし';
  $('#npcRows').closest('.scroll').scrollTop = 0;
  render();
}

function renderRace() {
  if ($('#race').hidden) return;
  const rows=raceComparison(rom,maps,values);
  const lines=rows.map(row=>{
    const line=document.createElement('div');
    const battles=row.encounters.map(n=>n===null?'—':n===undefined?'?':'$'+hex(n));
    const items=row.rewards.map(ids=>!ids?'?':ids.length?ids.map(id=>hex(id)).join('+'):'—');
    line.textContent='枠 '+row.vehicle+' · '+(row.price?row.price+'ケロ':'無料')+
      ' · '+row.speed+' px/更新 · '+row.updates+'回/マス · '+battles.join(' → ')+
      ' · 秘宝 '+items.join(' → ')+' · 計'+(row.total??'?')+'個';
    return line;
  });
  $('#raceRows').replaceChildren('区間順　'+raceMaps.map(hex).join(' → '),...lines);
}

function render() {
  renderRace();
  terrainView();
  selectWalker(null);
  const rows = evaluate(current.rows, values, bits);
  const ground = drawTiles(terrain,values,rom);
  renderLinks(ground);
  renderFieldScripts();
  renderInspection(ground,rows);
  $('#count').textContent = rows.length+' 件　採用 '+rows.filter(r => r.slot).length+' / 16';
  $('#detail').textContent = current.enabled ? '配置候補なし' : 'NPC 配置なし';
  const rewards=rows.map(r=>pickup(rom,r,bits));
  const rewardInfo=$('#pickup');
  rewardInfo.hidden=true;
  const actors = $('#actors').getContext('2d');
  const preview = $('#preview').getContext('2d');
  actors.clearRect(0,0,1024,1024);
  preview.clearRect(0,0,24,24);
  $('#graphic').textContent = '';
  const visible = r => r.slot && r.image != null && $('#sprites').checked;
  $('#points').replaceChildren();
  $('#npcRows').replaceChildren();
  for (const r of rows) {
    if (visible(r)) drawSprite(actors,rom,spriteParts(rom,r),r.x*16,r.y*16);
    const tr = $('#npcRows').insertRow();
    const button = document.createElement('button');
    button.textContent = r.number;
    tr.insertCell().append(button);
    const event = hex(r.type)+':'+hex(r.event);
    for (const text of [r.x+', '+r.y, conditionText(r.condition), r.slot ?? r.reason, event])
      tr.insertCell().textContent = text;
    const reward=rewards[r.number-1];
    if (reward) tr.lastElementChild.append(document.createElement('br'),reward.label);
    tr.classList.toggle('out', !r.slot);
    const point = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    point.setAttribute('cx', r.x+0.5);
    point.setAttribute('cy', r.y+0.5);
    point.setAttribute('r', .72);
    const choose = number => {
      selected = number;
      highlight();
      $('#npcRows .active').scrollIntoView({block:'nearest'});
    };
    tr.onclick = () => choose(r.number);
    point.onclick = () => {
      const same = rows.filter(o => o.x === r.x && o.y === r.y);
      choose(same[(same.findIndex(o => o.number === selected)+1)%same.length].number);
    };
    $('#points').append(point);
  }
  function highlight() {
    const points = [...document.querySelectorAll('circle')];
    rows.forEach((r,i) => {
      const active = selected === r.number;
      $('#npcRows').rows[i].classList.toggle('active', active);
      points[i].style.stroke = active ? '#ffc577' : visible(r) ? 'transparent' : '';
      points[i].setAttribute('fill', visible(r) ? 'transparent' : active ? '#ffc577' : r.slot ? '#98e9ca' : 'transparent');
      if (!active) return;
      rewardInfo.hidden=!rewards[i];
      rewardInfo.textContent=rewards[i]?.detail ?? '';
      getMoves = player => movementOptions(rom,terrain.set,ground,rows,r,player);
      const picker = $('#player');
      picker.replaceChildren(new Option('なし',''));
      initialMoves = getMoves();
      initialMoves.forEach((m,i)=>{
        const option = new Option(directions[i]+' ('+m.x+', '+m.y+')',String(i));
        option.disabled = m.status==='outside' || m.status==='occupied';
        picker.add(option);
      });
      const first = rows.find(n=>n.slot && n.x===r.x && n.y===r.y);
      $('#talk').onclick = () => previewTalk(first);
      selectWalker(r);
      const parts = spriteParts(rom,r);
      preview.clearRect(0,0,24,24);
      drawSprite(preview,rom,parts,4,4);
      const source = r.image == null ? '画像未確定' :
        '画像 $'+hex(r.image)+' · '+hex(parts[0].offset>>14)+':'+hex(0x4000+(r.image%64)*256);
      $('#graphic').textContent = '画像枠 '+r.imageSlot+' · '+source+' · '+['下','上','左','右'][r.direction]+
        ' · 姿勢 '+r.pose+(parts.length ? ' · タイル '+parts.map(p=>hex(p.tile)).join(' ') : '');
      $('#detail').textContent = '候補 '+r.number+'　07:'+hex(r.pc)+'　'+
        (r.slot ? '枠 '+r.slot : r.reason);
    });
  }
  highlight();
}

let walker, walkTimer, moves, initialMoves, getMoves;
$('#player').onchange = () => selectWalker(walker,direction.selectedIndex);
const verdict = {player:'プレイヤー占有', open:'通行可', outside:'範囲外', occupied:'NPC占有', wall:'進入禁止', mask:'属性不一致', both:'属性下位が3', unknown:'未確定'};
const directions = ['下','上','左','右'];
const direction = $('#direction'), step = $('#walkStep'), phase = $('#phase');
function pauseWalk() {
  clearInterval(walkTimer);
  walkTimer = null;
  $('#walkPlay').textContent = '1マス進む';
}
function selectWalker(row, facing = row?.direction) {
  pauseWalk();
  walker = row;
  $('#walk').hidden = !row;
  if (!row) return;
  const player = initialMoves[$('#player').value];
  $('#talk').disabled = !player || !row.slot;
  moves = player ? getMoves(player) : initialMoves;
  direction.selectedIndex = facing;
  step.value = phase.value = 0;
  $('#walkInfo').textContent = '候補 '+row.number+' · '+(row.reason ?? (row.fixed ? '自動移動の対象外' : '自動移動の候補'))+
    (row.image == null ? ' · 画像未確定' : '');
  $('#routes').replaceChildren(...moves.map((m,i)=>{
    const button = document.createElement('button');
    button.textContent = directions[i]+' · '+(m.occupant ? '候補 '+m.occupant+' が占有' : verdict[m.status]);
    button.onclick = () => {
      direction.selectedIndex = i;
      direction.dispatchEvent(new Event('input'));
    };
    return button;
  }));
  drawWalk();
}
function describeWrites(writes) {
  return writes.map(([addr,n])=>hex(addr)+' ← $'+hex(n)).join('、');
}
function describeFieldEvent(e) {
  let text=hex(e.pc)+' · '+hex(e.type)+' '+hex(e.arg);
  if (e.temporary) text+=' · 再戦用の一時転送';
  if (e.extra!=null) text+=' '+hex(e.extra);
  if (e.type===0xf0 && e.arg<4) text+=' · プレイヤーを'+directions[e.arg]+'へ1マス強制移動';
  if (e.type===0xf0 && e.arg===0x0d) text+=' · 現在の状態で地形を再展開（00:2232）';
  if (e.type===0xf1 || e.type===0xf6) {
    const steps=e.arg>>4;
    text+=' · '+(e.type===0xf1?'プレイヤー':'NPC 枠 '+((e.extra&15)+1));
    text+=' · '+directions[e.arg&3]+(steps?'へ'+steps+'歩':'向き指定のみ');
    text+=e.type===0xf1?'（移動中は無視）':'（姿勢3は表示方向を維持）';
  }
  if (e.destination!=null) text+=' · 移動先表 07:'+hex(e.destination);
  if (e.vehicle) text+=' · 乗車枠 '+e.vehicle+'（降りた位置の保存先 '+hex(e.record)+'）';
  if (e.saved) text+=' · 保存位置 C316';
  if (e.item) text+=' · '+(e.item.name || 'アイテム $'+hex(e.arg))+
    ' を入手（仮定） · 最初の空き枠へ。満杯なら入れ替える枠を選ぶまで待機。'+
    '初期使用回数 '+(e.item.uses===0xfe?'表示なし':e.item.uses)+'（0C:'+hex(e.item.usesAddress)+'）';
  if (e.slot!=null) text+=' · '+hex(e.slot)+' と C2D9 を各+1 · '+hex(e.slot+1)+' ← 0C:'+hex(0x7f80+e.arg);
  if (e.type===0xf0 && e.arg===0x16) text+=' · 主人公を表示（C45B の非表示指定を解除）';
  if (e.type===0xf0 && e.arg===0x17) text+=' · 秘宝を全消去（14枠の個数と付随値、合計を0にする。開封記録は残る）';
  if (e.type===0xf0 && e.arg===0x18) text+=' · 秘宝の合計を78個に設定。個数は番号00〜07で OR $09、08〜0Dで OR $01。付随値は0C:7F80から再読込';
  if (e.effect) text+=' · '+e.effect;
  if (e.writes) text+=' · '+describeWrites(e.writes);
  return text;
}
let assumedReturn, refreshLink;
function setReturn(record) {
  assumedReturn=record;
  $('#savedPosition').textContent=record ? '仮の保存位置 C316〜C319 · '+record.map(hex).join(' ') : '';
  $('#clearReturn').hidden=!record;
  refreshLink?.();
}
$('#clearReturn').onclick=()=>{
  setReturn();
  $('#talkResult').hidden=true;
};
function renderInspection(ground,rows) {
  const svg=$('.surface svg'), panel=$('#inspect');
  svg.onclick=e=>{
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    const x=Math.floor(p.x), y=Math.floor(p.y);
    if (x<0 || y<0 || x>=64 || y>=64) return;
    inspected=inspected?.x===x && inspected.y===y ? null : {x,y};
    update();
  };
  function update() {
    if (!inspected) {
      $('#inspected').setAttribute('d','');
      panel.textContent='マスをクリックして足元と正面のAボタン処理を比較';
      return;
    }
    const {x,y}=inspected;
    const {tile,attribute,numbered,foot,forced,front,alternate}=inspectCell(current,ground,rom,terrain.set,rows,x,y);
    const event=({index,entry})=>'表 #'+index+' → '+(entry ? hex(entry.type)+':'+hex(entry.arg) : '表外');
    const action=front.kind==='npc' ? 'NPC 候補 '+front.number+' を優先'
      : front.kind==='numbered' ? '連番マスのため終了'
      : front.kind==='event' ? event(front) : '属性が $E0 未満のため終了';
    $('#inspected').setAttribute('d','M'+x+' '+y+'h1v1h-1z');
    panel.replaceChildren(...[
      '展開後 ('+x+', '+y+') · 地形 $'+hex(tile)+' · 属性 $'+hex(attribute),
      '足元の表参照　'+(foot ? (numbered?'連番 ':'属性 ')+event(foot) : 'なし'),
      ...(forced ? ['強制移動　'+directions[forced.direction]+'へ1マス · F0:'+hex(forced.direction)+' · 速度値 '+forced.speed+'（予約枠が空の場合）'] : []),
      '正面から A（状態1F = 0）　'+action,
      '足元で A（状態1F ≠ 0）　'+(alternate ? 'F0:05 を要求' : '終了')
    ].map(text=>Object.assign(document.createElement('div'),{textContent:text})));
    if (alternate) {
      const details=document.createElement('details');
      const summary=document.createElement('summary');
      summary.textContent='F0:05 · 降りる方向を比較（状態1F = 1〜4 と仮定）';
      details.append(summary);
      const verdict={outside:'範囲外',occupied:'NPC が占有',event:'属性 $E0 以上',
        both:'属性の下位2ビットが11',unknown:'マスク未確定',mask:'地形マスクに抵触',
        allowed:'現在地を保存 → 状態1Fを0にして移動要求'};
      for (const m of dismountOptions(rom,terrain.set,ground,rows,x,y)) {
        const line=document.createElement('div');
        line.textContent=directions[m.direction]+' ('+m.x+', '+m.y+')'+
          (m.attribute==null ? '' : ' · 属性 $'+hex(m.attribute))+' · '+verdict[m.status];
        details.append(line);
      }
      details.append('初期配置と地形からの予測。乗り物の位置や移動の成否は未確認です。');
      panel.append(details);
    }
  }
  update();
}
function renderLinks(ground) {
  const panel=$('#links'), picker=$('#exit'), facing=$('#facing'), follow=$('#follow');
  const scanned=exits(current,ground).concat(attributeExits(current,ground,rom,terrain.set));
  const missing=scanned.filter(l=>!l.entry).length;
  const links=scanned.map(link=>{
    const branch=terrainBranch(rom,link.entry,values);
    const key=link.attribute==null ? String(link.index) : 'attr-'+link.x+'-'+link.y;
    return {...link,key,branch,event:branch?.event??link.entry};
  }).filter(l=>l.event?.target || l.event?.saved);
  panel.hidden=!links.length && !missing;
  $('#links summary').textContent='移動マス · '+links.length+'件（地形展開後）'+
    (missing ? ' · 表外 '+missing+'件（仮の進行状態を確認）' : '');
  const previous=picker.value;
  picker.replaceChildren(...links.map(({key,x,y,attribute,entry,event:e,branch})=>new Option(
    '('+x+', '+y+') · '+(attribute==null ? '' : '属性 $'+hex(attribute)+' → ')+(branch ? hex(entry.type)+':'+hex(entry.arg)+' → ' : '')+
    hex(e.type)+':'+hex(e.arg)+' → '+(e.saved?'保存位置':'07:'+hex(e.target)),key)));
  if (links.some(l=>l.key===previous)) picker.value=previous;
  function update() {
    const link=links[picker.selectedIndex];
    $('#entrance').setAttribute('d',panel.open && link ? 'M'+link.x+' '+link.y+'h1v1h-1z' : '');
    if (!link) {
      follow.disabled=facing.disabled=true;
      $('#linkInfo').textContent='';
      return;
    }
    const {x,y,entry,event,branch}=link;
    const player={address:current.address,x,y,direction:facing.selectedIndex};
    const [move]=transfers(rom,[{events:[event]}],values,bits,{player,saved:assumedReturn});
    const target=maps.find(m=>m.address===move.address);
    facing.disabled=!!event.saved;
    follow.disabled=!target;
    $('#linkInfo').textContent='表 #'+entry.index+' · 07:'+hex(entry.pc)+' · 地形 $'+hex(link.layer)+
      (link.attribute==null ? '' : ' · 属性 $'+hex(link.attribute)+' の下位5ビットで表を選択')+
      (branch ? ' · '+hex(branch.check.bank)+':'+hex(branch.check.pc)+' 状態 '+hex(branch.check.id)+
        ' = '+branch.check.value+'（'+branch.check.min+'〜'+branch.check.max+'）'+
        (branch.check.pass?'範囲内':'範囲外')+' → '+hex(branch.call.pc) : '')+
      (target ? ' → ('+move.x+', '+move.y+') '+directions[move.direction]+'向き · '+
        (event.saved?'復帰':'移動時に仮保存')+' '+move.saved.map(hex).join(' ') : ' · 保存位置未指定');
    follow.onclick=()=>{
      if (!target) return;
      if (!event.saved) setReturn(move.saved);
      $('#filter').value='';
      selectMap(target);
      $('nav .active').scrollIntoView({block:'nearest'});
    };
  }
  refreshLink=panel.ontoggle=picker.onchange=facing.onchange=update;
  update();
}
function transferView(move,from) {
  const {event,address,x,y,direction,occupants}=move;
  const label=hex(event.type)+':'+hex(event.arg)+' → ';
  if (address==null) {
    const note=document.createElement('div');
    note.textContent=label+(event.saved ? '保存位置 C316（移動前の記録が必要）' : '移動先未確認');
    return note;
  }
  const panel=document.createElement('details');
  panel.className='transfer';
  const title=document.createElement('summary');
  title.textContent=label+(event.temporary?'一時転送直後 ':'')+'07:'+hex(address)+' · ('+x+', '+y+') '+directions[direction]+'向き · NPC '+occupants.length+'件';
  panel.append(title);
  if (event.temporary) {
    const pos=move.temporaryReturn;
    const info=document.createElement('div');
    info.textContent='一時退避先 C45C〜C45F（空と仮定） · '+(pos
      ? '07:'+hex(pos.address)+' ('+pos.x+', '+pos.y+') '+directions[pos.direction]+'向き'
      : '転送前の位置が未確定')+' · 通常の保存位置 C316 は維持';
    panel.append(info);
  } else if (move.saved) {
    const info=document.createElement('div');
    info.textContent=(event.saved ? '読出し（仮定）' : '保存予測')+' C316〜C319 · '+move.saved.map(hex).join(' ')+' ';
    if (!event.saved) {
      const pin=document.createElement('button');
      pin.textContent='別の会話の 06 FF に使う';
      pin.onclick=()=>setReturn(move.saved);
      info.append(pin);
    }
    panel.append(info);
  }
  const destination=maps.find(m=>m.address===address);
  if (destination) {
    const go=document.createElement('button');
    go.textContent='移動時の状態・Bit を引き継いで開く';
    go.onclick=()=>{
      values.set(move.values);
      bits.set(move.bits);
      setReturn(move.saved);
      $('#filter').value='';
      selectMap(destination);
      $('nav .active').scrollIntoView({block:'nearest'});
    };
    panel.append(go);
  }
  panel.ontoggle=()=>{
    if (!panel.open || panel.querySelector('canvas')) return;
    const pair=document.createElement('div');
    pair.className='mapPair';
    const layer=Number($('#layer').value)||0;
    if (from?.address!=null) pair.append(placementView(from.event?'前の到着予測':'会話・イベント開始時',from,layer));
    pair.append(placementView(event.temporary?'一時転送直後':'到着予測',move,layer));
    const caption=document.createElement('div');
    caption.textContent='地形 $'+hex(layer)+' · 橙枠は位置、青丸はNPCの初期配置予測';
    panel.append(pair,caption);
  };
  return panel;
}

function placementView(label,{address,x,y,occupants,values},layer) {
  const target=commands(rom,address);
  const panel=document.createElement('div');
  const heading=document.createElement('strong');
  heading.textContent=label+' · 07:'+hex(address)+' · NPC '+occupants.length+'件'+
    (x==null?' · 位置不明':' · ('+x+', '+y+')');
  panel.append(heading);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  paintMap(canvas,rom,target,drawTiles(target,values,rom),layer,$('#mono').checked);
  const ctx=canvas.getContext('2d');
  panel.append(canvas);
  for (const r of occupants) {
    ctx.fillStyle='#40caff';
    ctx.strokeStyle='#102337';
    ctx.lineWidth=3;
    ctx.beginPath();
    ctx.arc(r.x*16+8,r.y*16+8,7,0,Math.PI*2);
    ctx.fill();
    ctx.stroke();
    const row=document.createElement('div');
    row.textContent='枠 '+r.slot+' · 候補 '+r.number+' ('+r.x+', '+r.y+') · '+hex(r.type)+':'+hex(r.event);
    panel.append(row);
  }
  if (x!=null) for (const [color,width] of [['#231308',8],['#ffaf43',5]]) {
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.strokeRect(16*x-4,16*y-4,24,24);
  }
  return panel;
}
function comparison(op){
  if(op===0x44) return ' と異なる場合は4バイト飛ばす';
  return (op===0x45 ? ' 未満' : ' 以上')+'なら4バイト飛ばす';
}
function renderFieldScripts() {
  const menu=$('#fieldScripts .mode'), out=$('#fieldResult');
  menu.replaceChildren();
  out.replaceChildren();
  for (const row of current.entries) {
    const entry=scriptEntry(rom,row.type,row.arg);
    if (entry.kind!=='script') continue;
    const button=document.createElement('button');
    button.textContent='#'+row.index+' · '+hex(row.type)+':'+hex(row.arg);
    button.onclick=()=>{
      out.textContent='表 '+button.textContent+' → 入口 '+hex(entry.bank)+':'+hex(entry.pc)+'（起動条件は未判定）';
      previewScript(out,entry);
    };
    menu.append(button);
  }
  $('#fieldScripts').hidden=!menu.childElementCount;
}

function previewTalk(first) {
  const side = $('#player').selectedIndex-1;
  const result = interaction(rom, first, initialMoves[side], side, values[31]);
  const out = $('#talkResult');
  selectWalker(walker,first===walker ? result.direction : walker.direction);
  const reasons = {
    alternate:'状態1Fが非ゼロ · 00:3162 へ分岐', unavailable:'対象外',
    unknown:'判定に必要な値が未確定', blocked:'地形マスク不一致で終了',
    up:'00:3104 · '+pickup(rom,first,bits)?.label, special:first.event===0xff?'宿屋 · 01:628A':'店 · 01:647F',
    exception:'番号70の特殊処理', invalid:'表の参照先が範囲外'
  };
  const id = hex(first.type)+':'+hex(first.event);
  const address = pc => hex(result.bank)+':'+hex(pc);
  const detail = result.kind==='script'
    ? (first.pose===3?'姿勢3で向きを保持':'Pの方を向く')+' · 表 '+address(result.table)+' → 入口 '+address(result.pc)
    : reasons[result.kind];
  out.textContent = first!==walker ? '同じマスの候補 '+first.number+' が優先されます。そちらを選択してください。'
    : '候補 '+first.number+' ('+id+') · '+directions[first.direction]+' → '+directions[result.direction]+' · '+detail;
  if (first===walker && result.kind==='script') {
    const {x,y}=initialMoves[side];
    previewScript(out,result,{address:current.address,x,y,direction:side^1},{first,side});
  }
  out.hidden=false;
}

function defeatView(steps,player) {
  const panel=document.createElement('details');
  const title=document.createElement('summary');
  title.textContent='敗北時の流れを見る（仮定）';
  panel.append(title);
  const state=values.slice(), flags=bits.slice();
  for (const step of steps) {
    applyStep(step,state,flags);
    if (step.events?.some(e=>e.destination!=null || e.saved ||
      (e.type===0xf0 && e.arg<4) || (e.type>=0xf1 && e.type<=0xf6))) player=undefined;
  }
  if (state[0x0b]) {
    panel.append('状態0Bが非ゼロのため再戦せず再起動');
    return panel;
  }
  const saved=assumedReturn;
  const result=document.createElement('div');
  for (const [count,label] of ['初回（C2A1 = 0）','再戦済み（C2A1 ≥ 1）'].entries()) {
    const button=document.createElement('button');
    button.textContent=label;
    button.onclick=()=>{
      const path=dialogue(rom,scriptEntry(rom,0,3),state,[count]);
      const [move]=transfers(rom,path.steps,state,flags,{player,saved});
      if (!move?.event.temporary || path.end!=='finished') {
        result.textContent='再戦選択までの経路が未確定';
        return;
      }
      const view=transferView(move);
      view.open=true;
      const step=path.steps.find(s=>s.events?.includes(move.event));
      result.replaceChildren(view,'会話再開 '+hex(step.bank)+':'+hex(step.fieldReturn)+
        ' → 00:A6 · 再戦選択時は (21, 29) · 勝利で退避先へ復帰、辞退で再起動');
    };
    panel.append(button);
  }
  panel.append(result);
  return panel;
}

function previewScript(out,result,player,talk,replay) {
  const heading=out.textContent;
  const state=replay ? Object.assign(new Uint8Array(32),replay.initial) : values;
  show(replay?.answers??replay??[]);
  function show(answers) {
    out.textContent=heading;
    const {steps,end}=dialogue(rom,result,state,answers);
    const blocks=dialogueBlocks(steps);
    for (const text of blocks) {
      const block=document.createElement('p');
      block.textContent=text;
      out.append(block);
    }
    const trace=document.createElement('details');
    trace.open=!!replay || !blocks.length;
    const summary=document.createElement('summary');
    summary.textContent='命令の流れ（'+steps.length+'件）';
    const list=document.createElement('ol');
    for (const s of steps) {
      const item=document.createElement('li');
      const label=hex(s.bank)+':'+hex(s.pc)+' · ';
      let action='命令 '+hex(s.op);
      if (s.control) action+=' · '+({advance:'1行進む',newline:'2行進む',wait:'入力待ち',close:'ウィンドウ終了処理',noop:'続行',refresh:'表示更新（1909 → 068F）',partyUpdate:'HP・使用回数の回復（01:501E）'})[s.control];
      if (s.control==='partyUpdate') action+=' · '+(s.includeFifth?'5人目も判定':'5人目は対象外')+'（回復量・回数は未反映）';
      if (s.resume) action+=' · 復帰 → '+hex(s.resume.bank)+':'+hex(s.resume.pc);
      else if (s.op===0 || s.op===0x0e) action+=' · 終了';
      if (s.advance!=null) action+=' · 表示位置を右へ '+s.advance;
      if (s.bit!=null) action+=' · 会話Bit '+hex(s.bit)+' を'+(s.bitValue ? 'セット' : 'クリア')+'（$'+hex(s.bitAddress)+' の bit '+(s.bit&7)+'）';
      if (s.table!=null) action+=' · 0F:'+hex(s.table)+' → 0F:'+hex(s.target);
      if (s.amount!=null) action+=' · 01:5027 · 加算量 '+s.amount+'（上限あり・パーティー変更は未反映）';
      if (s.updates!=null) action+=' · 表示更新 '+s.updates+' 回';
      if (s.member!=null) action+=' · 5人目を設定 · ID $'+hex(s.member)+' · 0F:'+hex(s.nameAddress)+' → C280（4バイト）';
      if (s.order!=null) action+=' · 並び順を初期化 · C2A0 ← $'+hex(s.order);
      if (s.search!=null) action+=' · '+s.members+'人分と C2B9 から $'+hex(s.search)+' を検索'+
        (s.skip==null ? '' : s.skip ? ' · 一致なし → 4バイト飛ばす' : ' · 一致 → 続行');
      if (s.op===0x47) {
        action+=' · 選択結果 FF8C';
        if (s.selection!=null) action+=' = $'+hex(s.selection);
        if (s.selection===255) action+=' · FFB0 と C31A を保持';
        else if (s.selectedValue!=null) action+=' · 0F:'+hex(s.lookup)+' → FFB0 と C31A に $'+hex(s.selectedValue);
      }
      if (s.threshold!=null) action+=' · '+s.field+(s.counter==null ? '' : '（仮定 '+s.counter+'）')+
        ' が '+s.threshold+comparison(s.op)+(s.skip==null ? '' : s.skip ? ' → +4' : ' → 続行');
      if (s.op===0x16) action+=' · '+(s.skip==null ? '入力待ち' : s.skip ? 'いいえ（1）→ 4バイト飛ばす' : 'はい（0）→ 続行');
      if (s.checkBattle) action+=' · 直前の戦闘から復帰（仮定 C763 = 0）→ 続行';
      if (s.encounter!=null) action+=' · 戦闘 $'+hex(s.encounter)+
        (s.record==null ? ' · 状態と乱数で選択' : ' · 表 0D:'+hex(s.record)+' · 参照 0D:'+hex(s.variant))+
        (s.escapeBlocked==null ? '' : s.escapeBlocked ? ' · 逃走不可（D844 bit 5）' : ' · 逃走判定あり（D844 bit 5 = 0）')+
        (s.returned ? ' · C763 = 0 と仮定して復帰' : '');
      if (s.command!=null && s.op===0x20) action+=' · 末尾の空白を除く → 命令 '+hex(s.command);
      if (s.arg!=null) action+=' · $'+hex(s.arg);
      if (s.source) action+=' · '+s.source;
      if (s.run) action=(s.command!=null ? action+' · ' : '')+'文字出力（'+s.run.length+'バイト）「'+s.run.text+'」'+
        (s.run.unknown ? ' · 未確定 '+s.run.unknown+'字' : '');
      if (s.id!=null) action+=' · 状態 '+hex(s.id)+' = '+s.value+
        (s.op===0x15 ? '（'+s.min+'〜'+s.max+'）'+(s.pass?'範囲内 → 続行':'範囲外 → 4バイト飛ばす') : ' → '+s.after);
      if (s.id===0x18 && s.after!=null) action+=' · ドア／テレポートの行き先 '+(s.after+1)+' 件（使用可能時）';
      if (s.price!=null) action+=' · 所持金から '+s.price+' ケロを引く（下限0）';
      if (s.events) action+=' · フィールド処理';
      else if (s.type!=null) action+=' · 呼び出し指定 '+hex(s.type)+':'+hex(s.event);
      if (s.op===0x4a) action+=' · 文字ごとに12回待つ（A早送り・B一時停止を無効化）';
      if (s.writes) action+=' → '+describeWrites(s.writes)+' → 続行';
      if (s.op===0x4c) action+=' · ドアとテレポートのフィールド使用を禁止';
      if (s.op===0x34) action+=' · 仲間の作成（01:5006、枠1〜3）'+
        (s.creationComplete ? ' · 作成完了と仮定して復帰（メンバー情報は未反映）' : '');
      if (s.op===0x4d) action+=' · 入力待ち後に 00:0200 へ';
      if(replay && [...(replay.selection??[]),replay].some(p=>p.bank===s.bank && p.pc===s.pc)) {
        const mark=document.createElement('mark');
        mark.textContent=label+action;
        item.append(mark);
      } else item.textContent=label+action;
      if (s.events) {
        for (const event of s.events) {
          const line=document.createElement('div');
          line.textContent=describeFieldEvent(event);
          if(replay?.commandPc===event.pc && s.bank===replay?.bank){
            const mark=document.createElement('mark');
            mark.textContent=line.textContent;
            line.replaceChildren(mark);
          }
          if(out.matches('#resource article'))panel.linkSound(line,event);
          item.append(line);
        }
        if (s.terminator!=null) item.append(hex(s.terminator)+' · FF 終端 ');
        if (s.notification) item.append((s.notification.itemId!=null?'アイテム取得の通知 01:07 → ':'秘宝取得の通知 01:02 → ')+hex(s.notification.bank)+':'+hex(s.notification.pc));
        else if (s.fieldReturn!=null) item.append('復帰 → '+hex(s.bank)+':'+hex(s.fieldReturn));
      }
      list.append(item);
    }
    const last=steps.at(-1);
    const reasons={creation:'仲間の作成待ち',selection:'選択結果 FF8C 未指定',battleStatus:'戦闘状態 C763 未確定',search:'検索結果待ち',counter:last?.field+' の値が未指定',choice:'入力待ち',battle:'戦闘結果待ち',unsupported:'未対応命令 $'+hex(last?.op??0),boundary:'バンク境界',
      invalid:'表の参照先が範囲外',exception:'通常呼び出し以外',revisit:'再帰呼び出し',limit:dialogueLimit+'ステップの上限',fieldLimit:'フィールド処理の上限',restart:'起動処理への移行'};
    trace.append(summary,list);
    const status=end==='finished' ? 'スクリプト終了' : reasons[end]+'で追跡停止';
    out.append('静的予測 · '+status+'。状態の変更は反映操作までこの表示内のみ。');
    if (end==='counter' || end==='selection') {
      const form=document.createElement('form');
      const label=document.createElement('label');
      const choices=end==='selection' ? musicChoices(rom) : [];
      const input=document.createElement(choices.length?'select':'input');
      if (choices.length) {
        label.textContent='命令 47 · 曲を選択（FF8C → FFB0） ';
        choices.forEach(({name,value},i)=>input.add(new Option(i+' · '+name+' → $'+hex(value),i)));
        input.add(new Option('キャンセル · 現在値を保持',255));
      } else {
        label.textContent='命令 '+hex(last.op)+' · '+last.field+' の仮の値（10進） ';
        Object.assign(input,{type:'number',min:0,max:255,required:true,placeholder:'0〜255'});
      }
      label.append(input);
      const button=document.createElement('button');
      button.textContent='続行';
      form.append(label,button);
      if (end==='selection') {
        if (!choices.length) form.append(' 選択肢を取得できません。255 で保持。');
      }
      else {
        form.append(' '+last.threshold+comparison(last.op));
        if (last.op===0x44) {
          const prior=steps.findLast(s=>s.op===0x47);
          if (prior?.selectedValue!=null) {
            input.value=prior.selectedValue;
            form.append(' 直前の命令47の書き込み値を仮入力。');
          }
        }
      }
      form.onsubmit=event=>{
        event.preventDefault();
        show([...answers,Number(input.value)]);
      };
      out.append(form);
    }
    if (end==='choice' || end==='battle' || end==='search' || end==='creation') {
      const actions=document.createElement('div');
      let labels;
      if (end==='creation') {
        labels=['仲間3人の作成完了と仮定'];
      } else if (end==='search') {
        const id=last.search;
        const name=id===255 ? null : textRun(rom,15,0x6640+8*id,8);
        const label=name?.length===8 && !name.unknown ? name.text.trimEnd() : '';
        actions.append('命令 17 · $'+hex(id)+(label?'「'+label+'」':'')+
          ' · '+last.members+'人の装備各8枠と持ち物16枠の検索結果を仮定 ');
        labels=['一致なし（4バイト飛ばす）','一致あり（続行）'];
      } else if (end==='choice') {
        actions.append('命令 16 · 選択してください（B は選び直し） ');
        labels=['はい（0 で続行）','いいえ（1 で4バイト飛ばす）'];
      } else {
        actions.append('命令 09 · '+(last.record==null ? '状態と乱数で選択 ' : '戦闘 $'+hex(last.encounter)+' '));
        labels=['戦闘から復帰と仮定（C763 = 0）'];
      }
      labels.forEach((label,value)=>{
        const button=document.createElement('button');
        button.textContent=label;
        button.onclick=()=>show([...answers,value]);
        actions.append(button);
      });
      out.append(actions);
    }
    if (answers.length) {
      const back=document.createElement('button');
      back.textContent='前の分岐に戻る';
      back.onclick=()=>show(answers.slice(0,-1));
      out.append(back);
    }
    if (end==='battle' && out.matches('#resource article')) panel.linkBattle(out,last.encounter);
    if (replay) {
      out.append(trace);
      if(replay.commandPc!=null)trace.querySelector('li div mark')?.scrollIntoView({block:'nearest'});
      return;
    }
    const moves=transfers(rom,steps,values,bits,{player,saved:assumedReturn});
    if (end==='battle') out.append(defeatView(steps,player));
    const canApply=end==='finished' && !moves.length && steps.some(s=>s.after!=null || s.bit!=null);
    if (canApply) {
      const apply=document.createElement('button');
      apply.textContent='終了時の状態・Bit を仮入力に反映';
      apply.onclick=()=>{
        for (const step of steps) {
          applyStep(step,values,bits);
        }
        selectMap(current);
      };
      out.append(apply);
    }
    if (moves.length) {
      const initial={address:current.address,...player,values:values.slice(),
        occupants:evaluate(current.rows,values,bits).filter(r=>r.slot)};
      moves.forEach((move,i)=>out.append(transferView(move,i ? moves[i-1] : initial)));
    }
    out.append(trace);
    if(talk && canApply){
      const comparison=revisit(rom,current,terrain,values,bits,talk.first,talk.side,steps);
      out.append(revisitView(talk.first,steps,values,bits,comparison));
    }
  }
}
function drawWalk() {
  $('#talkResult').hidden = true;
  if (!walker) return;
  const facing = direction.selectedIndex;
  const {x,y,dx,dy,frame} = walkState(walker,facing,step.valueAsNumber,phase.valueAsNumber);
  const move = moves[facing];
  const blocked = move.status==='outside';
  const fmt = n => n==null ? '不明' : '$'+hex(n);
  const eligible = walker.slot && !walker.fixed;
  $('#route').textContent = '足元 '+fmt(move.origin)+' · マスク '+fmt(move.mask)+
    (blocked ? ' · 範囲外' : ' · 移動先 '+fmt(move.target))+
    ' · 自動移動 '+(!eligible ? '対象外' : move.status==='unknown' ? '未確定' : move.status==='open' ? '可' : '不可');
  Array.from($('#routes').children).forEach((b,i)=>b.setAttribute('aria-pressed',String(i===facing)));
  step.disabled = $('#walkPlay').disabled = blocked;
  const ctx = $('#walkCanvas').getContext('2d');
  ctx.fillStyle = '#243936';
  ctx.fillRect(0,0,52,52);
  ctx.fillStyle = '#36524c';
  for (let i=0;i<9;i+=2) ctx.fillRect(2+(i%3)*16,2+Math.floor(i/3)*16,16,16);

  for (const m of moves) {
    ctx.fillStyle = m.status==='open' ? '#386759' : m.status==='unknown' ? '#705a35' : '#653d41';
    ctx.fillRect(18+(m.x-walker.x)*16,18+(m.y-walker.y)*16,16,16);
  }
  const occupied = occupancy(walker,move,step.valueAsNumber);
  ctx.strokeStyle = '#ffc577';
  if (occupied.source) ctx.strokeRect(18.5,18.5,15,15);
  for (const m of moves) {
    const left = 18+(m.x-walker.x)*16, top = 18+(m.y-walker.y)*16;
    if (m.occupant || m.status==='player' || (m===move && occupied.destination==='moving'))
      ctx.strokeRect(left+.5,top+.5,15,15);
    if (m.status==='player') {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 11px monospace';
      ctx.fillText('P',left+5,top+12);
    }
  }
  const target = {moving:'このNPC',player:'プレイヤー',neighbor:'候補 '+move.occupant};
  $('#occupancy').textContent = '出発マス '+(!walker.slot?'未配置':occupied.source?'このNPC':'空き')+
    ' → 移動先 '+(blocked?'範囲外':target[occupied.destination]??'空き');
  const parts = spriteParts(rom,{...walker,direction:facing},frame);
  const left = 18+(x-walker.x)*16+dx, top = 18+(y-walker.y)*16+dy;
  if (parts.length) drawSprite(ctx,rom,parts,left,top);
  else {
    ctx.fillStyle = '#ffc577';
    ctx.fillRect(left+6,top+6,4,4);
  }
  $('#stepValue').value = step.value+'/17';
  $('#phaseValue').value = phase.value+'/31';
  $('#walkState').textContent = blocked ? 'マップ外への移動はできません' : 'マス ('+x+', '+y+') · 補正 ('+dx+', '+dy+') px · OAM '+(frame?'C100':'C000');

}
for (const control of [direction,step,phase]) control.oninput = () => {
  pauseWalk();
  if (control === direction) step.value = 0;
  drawWalk();
};
$('#walkReset').onclick = () => selectWalker(walker);
$('#walk').ontoggle = () => { if (!$('#walk').open) pauseWalk(); };
$('#walkPlay').onclick = () => {
  if (walkTimer) return pauseWalk();
  if (step.valueAsNumber===17) step.value = 0;
  $('#walkPlay').textContent = '一時停止';
  walkTimer = setInterval(() => {
    step.stepUp();
    phase.value = (phase.valueAsNumber+1)&31;
    drawWalk();
    if (step.valueAsNumber===17) pauseWalk();
  },100);
};

function load(data, demo=false, state=0) {
  refreshLink=undefined;
  const visits=$('#visits');
  visits.hidden=!demo;
  if(demo) showVisits(visits);
  ({maps,rom}=data);
  panel.load(demo ? null : data);
  $('#status').textContent=demo
    ? '自作デモ · 渡し場　状態 00 を 0（工事中）と 1（開通後）に切り替え、候補1の下にプレイヤーを置いて話しかけてみましょう。'
    : 'Sa・Ga2 日本版 Rev 0　·　静的解析　·　状態は仮入力です。ROM は変更しません。';
  $('main').hidden=false;
  $('#filter').value='';
  setReturn();
  values.fill(0);
  bits.fill(0);
  values[0]=state;
  if (!$('#trace').hidden) $('#placements').click();
  $('#walk').open=demo;
  $('#layer').value='0';
  $('#npc').checked=true;
  layers();
  selectMap(demo ? maps[0] : maps.find(m=>m.address===0x56cb));
  if (!demo) {
    $('nav .active').scrollIntoView({block:'nearest'});
    if (params.has('game')) panel.show('game');
  }
}

$('#demo').onclick=()=>{if(panel.confirmReplace()) load(crossing(),true);};
const params=new URLSearchParams(location.search);
if (params.has('demo')) load(crossing(),true,Number(params.get('demo')==='1'));
