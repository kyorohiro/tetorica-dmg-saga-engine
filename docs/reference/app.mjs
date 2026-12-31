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
    if (ptr) {
      const shades=new Uint8Array(gb.memory.buffer,ptr,160*144);
      for(let i=0;i<shades.length;i++) {
        image.data.fill(255-85*shades[i],4*i,4*i+3);
        image.data[4*i+3]=255;
      }
      ctx.putImageData(image,0,0);
    }
    timer=requestAnimationFrame(run);
  } catch(error) { pause(true); $('#gameStatus').textContent=error.message; }
}
function start() {
  pause(true);
  const rom=project.assemble();
  new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
  if (!gb.boot()) throw Error('起動できません。');

  $('#gameStatus').textContent='Files から起動 · 16 banks';

  pause(false);
}
export function closeGame() {
  generation++;
  pause(true);
}
export function clearGame() {
  closeGame();
  project=null;
  ctx.clearRect(0,0,160,144);
  $('#gameStatus').textContent='';
}
export async function openGame(next) {
  const token=++generation;
  if (project===next) return;
  $('#pause').disabled=$('#reboot').disabled=true;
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
    $('#pause').disabled=$('#reboot').disabled=false;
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
