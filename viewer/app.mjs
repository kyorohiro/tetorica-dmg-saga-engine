import {spriteParts, drawSprite} from './sprites.mjs';
import {traceView} from "./trace.mjs";
import {openRom, evaluate, hex} from './maps.mjs';

const $ = selector => document.querySelector(selector);
const values = new Uint8Array(32), bits = new Uint8Array(256);
import {commands, render as paintMap} from './terrain.mjs';
let rom, maps, current, selected, terrain;
const trace = traceView(values, terrainView);
function terrainView() {
  const canvas = $('#terrain');
  canvas.hidden = $('#layer').value === 'off';
  const cells = trace.cells();
  if (!canvas.hidden) paintMap(canvas, rom, terrain, cells, Number($('#layer').value));
  $('#tile').textContent = '地形 $'+hex(terrain.offset)+' · タイルセット $'+hex(terrain.set);
}
$('#layer').onchange = terrainView;
function layers() {
  $('#points').style.display = $('#npc').checked ? '' : 'none';
  $('#actors').hidden = !$('#npc').checked || !$('#sprites').checked;
}
$('#npc').onchange = layers;
$('#sprites').onchange = () => { layers(); render(); };
$('#zoom').onchange = () => $('.surface').classList.toggle('large', $('#zoom').checked);
const conditionText = c => 'bit' in c ? 'Bit '+hex(c.bit)+' = 0'
  : c.min === 0 && c.max === 15 ? '常時' : '状態 '+hex(c.id)+' ∈ '+c.min+'–'+c.max;

$('#open').onclick = () => $('#rom').click();
$('#rom').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  $('#open').disabled = true;
  try {
    ({maps,rom} = await openRom(file));
    $('#status').textContent = 'Sa・Ga2 日本版 Rev 0　·　静的解析　·　状態は仮入力です。ROM は変更しません。';
    $('main').hidden = false;
    $('#filter').value = '';
    values.fill(0);
    bits.fill(0);
    selectMap(maps.find(m => m.address === 0x56cb));
    $('nav .active').scrollIntoView({block:'nearest'});
  } catch (error) {
    $('#status').textContent = error.message;
  } finally {
    $('#open').disabled = false;
  }
};

function list() {
  const query = $('#filter').value.trim().toUpperCase();
  const visible = maps.filter(m => [hex(m.address), ...m.refs].some(s => s.includes(query)));
  $('#total').textContent = visible.length+' / '+maps.length;
  $('nav').replaceChildren(...visible.map(m => {
    const b = document.createElement('button');
    b.textContent = '07:'+hex(m.address);
    b.append(document.createTextNode('   '+m.rows.length+' 件'));
    b.classList.toggle('active', m === current);
    b.onclick = () => selectMap(m);
    return b;
  }));
}
$('#filter').oninput = list;
$('#reset').onclick = () => {
  values.fill(0);
  bits.fill(0);
  selectMap(current);
};

function selectMap(m) {
  if (current !== m) $('.viewport').scrollTo(0,0);
  current = m;
  terrain = commands(rom,m.address);
  trace.load(terrain, rom);
  selected = 1;
  list();
  $('#map').textContent = '07:'+hex(m.address);
  $('#refs').textContent = '移動先　'+m.refs.join('　');
  $('#controls').replaceChildren();
  const seen = new Set();
  for (const c of [...m.rows.map(r=>r.condition), ...terrain.ops.filter(o=>o.op===10)]) {
    const bit = 'bit' in c;
    const key = bit ? c.bit : c.id;
    const name = (bit ? 'Bit ' : '状態 ')+hex(key);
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
  $('.scroll').scrollTop = 0;
  render();
}

function render() {
  terrainView();
  const rows = evaluate(current.rows, values, bits);
  $('#count').textContent = rows.length+' 件　採用 '+rows.filter(r => r.slot).length+' / 16';
  $('#detail').textContent = current.enabled ? '配置候補なし' : 'NPC 配置なし';
  const actors = $('#actors').getContext('2d');
  const preview = $('#preview').getContext('2d');
  actors.clearRect(0,0,1024,1024);
  preview.clearRect(0,0,24,24);
  $('#graphic').textContent = '';
  const visible = r => r.slot && r.image != null && $('#sprites').checked;
  $('#points').replaceChildren();
  $('tbody').replaceChildren();
  for (const r of rows) {
    if (visible(r)) drawSprite(actors,rom,spriteParts(rom,r),r.x*16,r.y*16);
    const tr = $('tbody').insertRow();
    const button = document.createElement('button');
    button.textContent = r.number;
    tr.insertCell().append(button);
    const event = hex(r.type)+':'+hex(r.event);
    for (const text of [r.x+', '+r.y, conditionText(r.condition), r.slot ?? r.reason, event])
      tr.insertCell().textContent = text;
    tr.classList.toggle('out', !r.slot);
    const point = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    point.setAttribute('cx', r.x+0.5);
    point.setAttribute('cy', r.y+0.5);
    point.setAttribute('r', .72);
    const choose = number => {
      selected = number;
      highlight();
      $('tbody .active').scrollIntoView({block:'nearest'});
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
      $('tbody').rows[i].classList.toggle('active', active);
      points[i].style.stroke = active ? '#ffc577' : visible(r) ? 'transparent' : '';
      points[i].setAttribute('fill', visible(r) ? 'transparent' : active ? '#ffc577' : r.slot ? '#98e9ca' : 'transparent');
      if (!active) return;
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
