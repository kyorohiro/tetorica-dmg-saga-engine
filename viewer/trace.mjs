import {hex} from './maps.mjs';
import {drawTiles, executionLength} from './terrain.mjs';

const names = ['終了','点','起点','矩形枠','矩形塗り','円周','線','全面','塗りつぶし','連続線','条件'];
function describe({op,x,y,id,min,max,first,second}) {
  const tile = n => '$'+hex(n);
  if (!op) return names[op];
  if (op===10) return '条件  状態 '+hex(id)+' ∈ '+min+'–'+max;
  if (op===7) return '全面  '+tile(x)+' / '+tile(y);
  if (op===8) return '塗りつぶし  '+tile(x);
  const args = first === undefined ? '' : '  '+tile(first)+(first===second?'':' / '+tile(second));
  return names[op]+'  ('+x+', '+y+')'+args;
}

export function traceView(values, repaint) {
  const $ = s => document.querySelector(s);
  let terrain, rom, rows, position=0, end=0, timer;
  function pause() {
    clearInterval(timer);
    timer = undefined;
    $('#play').textContent = '再生';
  }
  function seek(n) {
    position = Math.min(end, Math.max(0,n));
    if (position===end) pause();
    repaint();
  }
  function manual(n) { pause(); seek(n); }
  $('#seek').oninput = e => manual(e.target.valueAsNumber);
  $('#start').onclick = () => manual(0);
  $('#prev').onclick = () => manual(position-1);
  $('#step').onclick = () => manual(position+1);
  $('#finish').onclick = () => manual(end);
  $('#play').onclick = () => {
    if (timer) return pause();
    if (position===end) seek(0);
    $('#play').textContent = '一時停止';
    timer = setInterval(()=>seek(position+1),300);
  };
  function toggle(open) {
    pause();
    $('#trace').hidden = !open;
    $('#placement').hidden = open;
    $('#placements').setAttribute('aria-pressed',String(!open));
    $('#drawing').setAttribute('aria-pressed',String(open));
    repaint();
  }
  $('#placements').onclick = () => toggle(false);
  $('#drawing').onclick = () => toggle(true);

  function load(map, bytes) {
    pause();
    terrain = map;
    rom = bytes;
    rows = [...map.ops,map.end];
    position = end = executionLength(map,values);
    $('#listing').replaceChildren(...rows.map((item,i)=>{
      const button = document.createElement('button');
      const {pc,size} = item;
      const address = hex(pc>>14)+':'+hex(0x4000+(pc&0x3fff));
      const raw = Array.from(rom.subarray(pc,pc+size),hex).join(' ');
      button.textContent = address+'  '+raw.padEnd(11)+'  '+describe(item);
      button.onclick = () => manual(i+1);
      return button;
    }));
  }

  function cells() {
    $('#changes').setAttribute('d','');
    $('#origin').setAttribute('d','');
    if ($('#trace').hidden) return drawTiles(terrain,values,rom);
    const atEnd = position===end;
    end = executionLength(terrain,values);
    position = atEnd ? end : Math.min(position,end);
    if (position===end) pause();
    const grid = drawTiles(terrain,values,rom,position);
    const item = rows[position-1];
    for (let i=position-1;i>=0;i--) {
      const {op,x,y}=rows[i];
      if (op!==2) continue;
      $('#origin').setAttribute('d','M'+(x-1)+' '+(y+.5)+'h3m-1.5 -1.5v3');
      break;
    }
    const before = position ? drawTiles(terrain,values,rom,position-1) : grid;
    let path='', changed=0;
    for (let i=0;i<grid.length;i++) {
      if (grid[i]===before[i]) continue;
      changed++;
      path+='M'+(i%64)+' '+(i>>6)+'h1v1h-1z';
    }
    $('#changes').setAttribute('d',path);
    $('#seek').max = end;
    $('#seek').value = position;
    $('#start').disabled = $('#prev').disabled = !position;
    $('#step').disabled = $('#finish').disabled = position===end;
    const result = item?.op===10 ? ' · 値 '+values[item.id]+(position===end?' → 打ち切り':' → 続行') : '';
    $('#progress').textContent = position+' / '+end+'　'+(item ? describe(item) : '実行前')+
      result+' · '+changed+' マス変更';
    const list = $('#listing');
    for (let i=0;i<rows.length;i++) {
      const b=list.children[i];
      b.disabled=i>=end;
      b.classList.toggle('active',i===position-1);
    }
    const target = list.children[Math.max(position-1,0)];
    const y = target.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if (y<0 || y+target.offsetHeight>list.clientHeight)
      list.scrollTop+=y-list.clientHeight/2;
    return grid;
  }
  return {load,cells};
}
