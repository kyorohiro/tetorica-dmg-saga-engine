import {openingButtons,endFrame,talkFrame,fieldSnapshot} from './opening.mjs';
const $ = s=>document.querySelector(s);
const ctx=$('#lcd').getContext('2d'), image=ctx.createImageData(160,144);
let generation=0, project, gb, playing=false, timer, last, loading;
const held=new Map();
function setBusy(busy){
  for(const id of ['#openingTalk','#opening','#pause','#reboot'])$(id).disabled=busy;
}
function pause(stop) {
  cancelAnimationFrame(timer);
  held.clear();
  playing=!stop;
  $('#pause').textContent=playing?'一時停止':'再開';
  if (playing) {
    $('#openingResult').hidden=true;
    $('#gameStatus').textContent='Files から起動 · 16 banks';
    last=performance.now();
    timer=requestAnimationFrame(run);
  }
}
function run(now) {
  const interval=1000*70224/4194304;
  last=Math.max(last,now-interval*4);
  let ptr;
  try {
    while(now-last>=interval) {
      ptr=gb.frame([...held.values()].reduce((a,b)=>a|b,0));
      if (!ptr) throw Error('フレーム待ちが上限を超えました。');
      last+=interval;
    }
    if(ptr)draw(ptr);
    timer=requestAnimationFrame(run);
  } catch(error) { pause(true); $('#gameStatus').textContent=error.message; }
}
function draw(ptr) {
  const shades=new Uint8Array(gb.memory.buffer,ptr,160*144);
  for(let i=0;i<shades.length;i++) {
    image.data.fill(255-85*shades[i],4*i,4*i+3);
    image.data[4*i+3]=255;
  }
  ctx.putImageData(image,0,0);
}
function boot() {
  $('#openingResult').hidden=true;
  pause(true);
  const rom=project.assemble();
  new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
  if (!gb.boot()) throw Error('起動できません。');
}
function start() {
  boot();
  pause(false);
}
export function closeGame() {
  generation++;
  if(project && $('#opening').disabled){
    $('#gameStatus').textContent='早送りを中断 · 一時停止';
    setBusy(false);
  }
  pause(true);
}
export function clearGame() {
  closeGame();
  project=null;
  ctx.clearRect(0,0,160,144);
  $('#gameStatus').textContent='';
}
export async function openGame(next) {
  if(project===next)return;
  const token=++generation;
  setBusy(true);
  $('#gameStatus').textContent='起動中…';
  try {
    loading ??= fetch(new URL('./player.wasm',import.meta.url)).then(async res=>{
      if(!res.ok) throw Error('player.wasm を読み込めません。');
      const api=(await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports;
      api._initialize();
      return api;
    });
    gb=await loading;
    if(token!==generation || project===next) return;
    project=next;
    start();
    setBusy(false);
  } catch(error) {
    if(token!==generation) return;
    loading=null;
    project=null;
    $('#gameStatus').textContent=error.message;
  }
}
$('#reboot').onclick=()=>{if(confirm('セーブを消去して Files から再起動しますか？')) start();};
$('#pause').onclick=()=>pause(playing);
const keys=['KeyZ','KeyX','ShiftLeft','Enter','ArrowRight','ArrowLeft','ArrowUp','ArrowDown'];
window.onkeydown=e=>{
  const index=keys.indexOf(e.code);
  if(!playing || index<0 || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  held.set(e.code,1<<index);
};
window.onkeyup=e=>held.delete(e.code);
window.onblur=()=>held.clear();
for(const [i,name] of ['A','B','Select','Start','→','←','↑','↓'].entries()) {
  const b=document.createElement('button');
  b.textContent=name;
  b.onpointerdown=e=>{
    if(!playing) return;
    b.setPointerCapture(e.pointerId);
    held.set(e.pointerId,1<<i);
  };
  b.onlostpointercapture=e=>held.delete(e.pointerId);
  $('#pad').append(b);
}

$('#opening').onclick=async()=>{
  const aStart=Number($('#openingTalk').value);
  const finish=aStart?talkFrame:endFrame;
  if(!confirm('セーブを消去して Files から再起動し、冒頭を早送りしますか？ 最後の入力は'+(aStart?'下 → A（'+aStart+'）':'下')+'です。'))return;
  const token=++generation;
  setBusy(true);
  try {
    boot();
    for(let frame=1;frame<=finish;frame++){
      const ptr=gb.frame(openingButtons(frame,aStart));
      if(!ptr)throw Error('フレーム待ちが上限を超えました。');
      if(frame%360===0||frame===finish){
        draw(ptr);
        $('#gameStatus').textContent='早送り · '+frame+' / '+finish;
        if(frame!==finish){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(token!==generation)return;
        }
      }
    }
    const {map,x,y,slots,offsets,moving,type,event}=fieldSnapshot(gb);
    $('#gameStatus').textContent='固定入力終了 · 一時停止 · 07:'+map+' ('+x+', '+y+')';
    if(map!=='4833'||x!==31||![19,20].includes(y)||moving){
      $('#gameStatus').textContent+=' · 想定地点と異なります';
      return;
    }
    $('#gameStatus').textContent+=y===19?' · 移動なし':' · 下に1歩';
    const link=$('#openingEvent');
    link.hidden=true;
    if(aStart){
      const events=project.files.get('events/'+map+'.json');
      const matches=events.filter(e=>e.source==='NPC'&&e.type===type&&e.number===event);
      const hex=n=>n.toString(16).padStart(2,'0').toUpperCase();
      const key=hex(type)+':'+hex(event);
      $('#gameStatus').textContent+=type===255&&event===255?' · A 後の予約なし':' · A 後の予約 '+key;
      $('#gameStatus').textContent+='（A 開始 '+aStart+'）';
      if(matches.length===1){
        link.dataset.index=events.indexOf(matches[0]);
        link.textContent='Event '+key+' を開く';
        link.hidden=false;
      }
    }
    $('#walkLog').hidden=true;
    $('#finishTalk').hidden=!(aStart&&type===1&&event===8&&slots.some(s=>s.slot===0&&s.type===type&&s.event===event));
    showSlots(slots,offsets);
    $('#openingResult').hidden=false;
  } catch(error) {
    $('#gameStatus').textContent=error.message;
  } finally {
    if(token===generation)setBusy(false);
  }
};

function position(s,offsets){
  const {dx,dy}=offsets[s.slot];
  const shift=dx||dy?' + 移動補正 ('+dx+', '+dy+') px':'';
  return '枠'+s.slot+' ('+s.x+', '+s.y+')'+shift;
}

function showSlots(slots,offsets){
  $('#openingResult p').textContent='配置中の NPC（マップ全体） · '+
    slots.map(s=>position(s,offsets)).join(' ／ ');
}

$('#finishTalk').onclick=()=>{
  const log=$('#walkLog');
  log.replaceChildren();
  log.hidden=false;
  $('#finishTalk').hidden=true;
  const record=(frame,label,state)=>{
    const slot=state.slots.find(s=>s.slot===0);
    const row=document.createElement('li');
    row.textContent=frame+' · '+label+' · '+(slot?position(slot,state.offsets):'枠0 なし');
    log.append(row);
  };
  record(talkFrame,'会話中',fieldSnapshot(gb));
  let released=false;
  for(let f=talkFrame+1;f<=13240;f++){
    const ptr=gb.frame(f>=13200&&f<13204?1:0);
    if(!ptr){
      $('#gameStatus').textContent='フレーム待ちが上限を超えました。';
      return;
    }
    if(f<13200)continue;
    const state=fieldSnapshot(gb);
    if(!released&&state.type===255&&state.event===255){
      released=true;
      record(f,'予約解除',state);
    }
    const offset=state.offsets[0];
    const arrived=released&&offset&&offset.dx===0&&offset.dy===0;
    if(arrived||f===13240){
      record(f,arrived?'移動補正なし':'観測終了',state);
      draw(ptr);
      showSlots(state.slots,state.offsets);
      $('#gameStatus').textContent='一時停止 · '+f+' · '+(arrived?'枠0 の移動補正なし':'観測終了');
      break;
    }
  }
};
