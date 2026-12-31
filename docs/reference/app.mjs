import {importProject} from './project.mjs';
import {drawTiles,render} from '../viewer/terrain.mjs';
const $ = s=>document.querySelector(s);
const ctx=$('#lcd').getContext('2d'), image=ctx.createImageData(160,144);
let project, gb, playing=false, timer, last, tab, dirty=false;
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
  } catch(error) { pause(true); $('#status').textContent=error.message; }
}
function start() {
  pause(true);
  const rom=project.assemble();
  new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
  if (!gb.boot()) throw Error('起動できません。');
  dirty=false;
  $('#status').textContent='Files から起動 · 16 banks';
  show('game');
  pause(false);
}
$('#open').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file || (project && !confirm('現在の編集とセーブを破棄して開きますか？'))) return;
  $('#open').disabled=true;
  try {
    const next=await importProject(file);
    if(!gb) {
      const res=await fetch('./player.wasm');
      if(!res.ok) throw Error('player.wasm を読み込めません。');
      gb=(await WebAssembly.instantiate(await res.arrayBuffer())).instance.exports;
      gb._initialize();
    }
    project=next;
    $('#address').replaceChildren(...project.ids.map(id=>new Option('07:'+id,id)));
    $('#address').value=project.ids.find(id=>project.files.get('npc/'+id+'.json').length);
    tree();
    $('main').hidden=false;
    start();
  } catch(error) { $('#status').textContent=error.message; }
  finally { $('#open').disabled=false; }
};
function tree() {
  $('#tree').replaceChildren();
  for(const folder of ['maps','npc','banks']) {
    const group=document.createElement('details'), title=document.createElement('summary');
    title.textContent=folder+'/';
    group.append(title);
    for(const path of project.files.keys()) if(path.startsWith(folder+'/')) {
      const b=document.createElement('button');
      b.textContent=path.split('/')[1];
      b.onclick=()=>{
        if(folder==='banks') return show('bank',path);
        $('#address').value=b.textContent.split('.')[0];
        show(folder==='maps'?'map':'npc');
      };
      group.append(b);
    }
    $('#tree').append(group);
  }
}
function show(name,path) {
  tab=name;
  for(const button of document.querySelectorAll('nav button')) button.setAttribute('aria-pressed',button.id===name);
  $('#screen').hidden=name!=='game';
  $('#data').hidden=name==='game';
  if(name==='game') return;
  pause(true);
  $('#edit').replaceChildren();
  $('#terrain').hidden=name!=='map';
  $('#address').hidden=name==='bank';
  if(name==='bank') {
    $('#json').textContent=path+' · 16 KiB · 原本のコードとデータを保持';
    return;
  }
  const id=$('#address').value;
  const data=project.files.get((name==='map'?'maps/':'npc/')+id+'.json');
  const inspect=()=>$('#json').textContent=JSON.stringify(data,null,2);
  inspect();
  if(name==='map') {
    const rom=project.assemble();
    render($('#terrain'),rom,data.terrain,drawTiles(data.terrain,new Uint8Array(32),rom),0,true);
    $('#edit').textContent='状態値をすべて 0 にした地形の下層。現在地とは連動しません。';
    return;
  }
  $('#edit').textContent=data.length?'座標変更後は Game → Files から再起動で反映します。':'配置行なし';
  for(const row of data) {
    const line=document.createElement('p');
    line.textContent='NPC '+row.number+'　';
    for(const axis of ['x','y']) {
      const label=document.createElement('label'),field=document.createElement('input');
      label.textContent=axis+' ';
      Object.assign(field,{type:'number',min:0,max:63,value:row[axis]});
      field.onchange=()=>{
        if(!field.value || !field.validity.valid) { field.value=row[axis]; return; }
        row[axis]=field.valueAsNumber;
        dirty=true;
        $('#status').textContent='座標変更あり · 再起動で反映';
        inspect();
      };
      label.append(field);
      line.append(label);
    }
    $('#edit').append(line);
  }
}
for(const button of document.querySelectorAll('nav button')) button.onclick=()=>show(button.id);
$('#address').onchange=()=>show(tab);
$('#reset').onclick=()=>{if(confirm('セーブを消去して'+(dirty?'編集後の':'')+' Files から再起動しますか？')) start();};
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
