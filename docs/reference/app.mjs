import {openingButtons,endFrame,fieldSnapshot} from './opening.mjs';
const $ = s=>document.querySelector(s);
const ctx=$('#lcd').getContext('2d'), image=ctx.createImageData(160,144);
let generation=0, project, gb, playing=false, timer, last, loading;
const held=new Map();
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
    $('#opening').disabled=$('#pause').disabled=$('#reboot').disabled=false;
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
  $('#opening').disabled=$('#pause').disabled=$('#reboot').disabled=true;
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
    $('#opening').disabled=$('#pause').disabled=$('#reboot').disabled=false;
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
  if(!confirm('セーブを消去して Files から再起動し、A の連打と下入力で最初の一歩まで進めますか？'))return;
  const token=++generation;
  $('#opening').disabled=$('#pause').disabled=$('#reboot').disabled=true;
  try {
    boot();
    for(let frame=1;frame<=endFrame;frame++){
      const ptr=gb.frame(openingButtons(frame));
      if(!ptr)throw Error('フレーム待ちが上限を超えました。');
      if(frame%360===0||frame===endFrame){
        draw(ptr);
        $('#gameStatus').textContent='早送り · '+frame+' / '+endFrame;
        if(frame!==endFrame){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          if(token!==generation)return;
        }
      }
    }
    const {map,x,y,slots,moving}=fieldSnapshot(gb);
    $('#gameStatus').textContent='固定入力終了 · 一時停止 · 07:'+map+' ('+x+', '+y+')';
    if(map!=='4833'||x!==31||y!==20||moving){
      $('#gameStatus').textContent+=' · 想定地点と異なります';
      return;
    }
    $('#openingResult p').textContent='配置中の NPC（マップ全体） · '+
      slots.map(s=>'枠'+s.slot+' ('+s.x+', '+s.y+')').join(' ／ ');
    $('#openingResult').hidden=false;
  } catch(error) {
    $('#gameStatus').textContent=error.message;
  } finally {
    if(token===generation)$('#opening').disabled=$('#pause').disabled=$('#reboot').disabled=false;
  }
};
