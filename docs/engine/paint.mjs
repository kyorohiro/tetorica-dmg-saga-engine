import {npcDirections,actorPixels,enemyPixels,frames} from './sprites.mjs';

import {buildingPixels,buildingHeights,terrainKeys,terrainPixels} from './art.mjs';

const $=id=>document.getElementById(id);
export function paintBuildings(world,tool,refresh){
  const base=Object.fromEntries(Object.keys(buildingHeights).map(k=>[k,buildingPixels(k)]));
  paint({...world.buildings},base,changes=>{
    if(Object.keys(changes).length) world.buildings=changes;
    else delete world.buildings;
    refresh();
  },{buildings:true,tools:{house:'家',unlit:'灯台 · 消灯',lit:'灯台 · 点灯'},tool:tool==='L'?'unlit':'house'});
}
export function paintTerrain(world,tools,tool,refresh){
  const base=Object.fromEntries(terrainKeys.map(k=>[k,terrainPixels(k)]));
  paint({...world.terrain},base,changes=>{
    if(Object.keys(changes).length) world.terrain=changes;
    else delete world.terrain;
    refresh();
  },{terrain:true,tools,tool});
}
export function paintPeople(world,refresh){
  paint({...world.sprites},Object.fromEntries(frames.map(k=>[k,actorPixels(k)])),changes=>{
    if(Object.keys(changes).length) world.sprites=changes;
    else delete world.sprites;
    refresh();
  });
}
export function paintNpc(world,n,refresh){
  const base={npc:world.sprites?.npc??actorPixels('npc')};
  for(const d of npcDirections) base[d]=world.sprites?.npc??actorPixels('npc',d);
  paint({npc:n.pixels,...n.views},base,({npc,...views})=>{
    if(npc) n.pixels=npc;
    else delete n.pixels;
    if(Object.keys(views).length) n.views=views;
    else delete n.views;
    refresh();
  },{name:n.name||'町の人'});
}
export function paintEnemy(enemy,refresh){
  paint(enemy.pixels?{enemy:enemy.pixels}:{},{enemy:enemyPixels(enemy.sprite)},changes=>{
    if(changes.enemy) enemy.pixels=changes.enemy;
    else delete enemy.pixels;
    refresh();
  });
}

function paint(initial,base,save,{name,terrain,buildings,tool,tools}={}){
  const dialog=$('paint'),canvas=$('dots'),mini=$('mini'),dir=$('direction'),pose=$('pose');
  const background=terrain||buildings,enemy=!!base.enemy;
  const width=enemy||buildings?32:16,unit=buildings?10:enemy?18:24;
  let height;
  const colors=enemy||background?['#fff','#aaa','#555','#000']:[null,'#fff','#555','#000'];
  const labels=enemy||background?['白','薄灰','濃灰','黒']:['透明','白','濃灰','黒'];
  let data=name?{...initial}:{...base,...initial},color=3,stroke=null,copy=null;
  const undo=[],redo=[];
  // Keep missing overrides distinct from edits that happen to match the base.
  const value=k=>data[k]??data.npc??base[k];
  const key=()=>background||name?dir.value:enemy?'enemy':dir.value==='npc'?'npc':dir.value+pose.value;
  const linked=()=>!background&&!enemy&&!name&&dir.value!=='npc'&&$('linkPoses').checked;
  const selected=()=>linked()?[0,1,2].map(n=>dir.value+n):[key()];
  $('paintTitle').textContent=enemy?'敵の絵 · 32×16':'人物の絵 · 16×16';
  if(name) $('paintTitle').textContent=name+' · 16×16';
  $('poseBar').hidden=enemy;
  dir.replaceChildren(...Object.entries({down:'主人公 ↓',up:'主人公 ↑',left:'主人公 ←',right:'主人公 →',npc:'町の人（共通）'}).map(([k,v])=>new Option(v,k)));
  dir.setAttribute('aria-label',buildings?'建物':terrain?'地形':'人物と向き');
  if(background){
    const keys=Object.keys(base);
    dir.replaceChildren(...keys.map(k=>new Option(tools[k],k)));
    if(keys.includes(tool)) dir.value=tool;
  }
  if(name){
    const labels={npc:'基本の絵',down:'↓ 下',up:'↑ 上',left:'← 左',right:'→ 右'};
    dir.replaceChildren(...Object.entries(labels).map(([k,v])=>new Option(v,k)));
  }
  pose.replaceChildren(...['停止','歩行 1','歩行 2'].map((v,i)=>new Option(v,i)));
  $('linkPoses').checked=false;
  canvas.width=width*unit;

  const swatches=labels.map((label,i)=>{
    const b=document.createElement('button');
    b.textContent=label;
    b.style.background=colors[i]??'#293e40';
    b.style.color=colors[i]&&i<2?'#111':'white';
    b.onclick=()=>{color=i;draw();};
    return b;
  });
  $('palette').replaceChildren(...swatches);
  function draw(){
    height=value(key()).length/width;
    if(canvas.height!==height*unit) canvas.height=height*unit;
    if(background) $('paintTitle').textContent=(buildings?'建物':'地形')+'の絵 · '+width+'×'+height;
    const player=!background&&!enemy&&!name&&dir.value!=='npc';
    pose.hidden=$('linkLabel').hidden=!player;
    $('copyDot').hidden=$('pasteDot').hidden=enemy;
    $('pasteDot').disabled=copy?.length!==value(key()).length;
    $('backDot').disabled=!undo.length;
    $('nextDot').disabled=!redo.length;
    swatches.forEach((b,i)=>b.setAttribute('aria-pressed',i===color));
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#576366';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    const poses=player?[0,1,2].map(n=>dir.value+n):[key()];
    mini.width=poses.length*(width+2)-2;
    mini.height=height;
    const preview=mini.getContext('2d');
    poses.forEach((id,n)=>{
      for(let i=0;i<value(id).length;i++){
        const x=i%width,y=Math.floor(i/width),shade=colors[value(id)[i]];
        if(id===key()){
          ctx.fillStyle=shade??((x+y)%2?'#bfd1cd':'#869b98');
          ctx.fillRect(x*unit,y*unit,unit-1,unit-1);
        }
        preview.fillStyle=shade??'#aaa';
        preview.fillRect(n*(width+2)+x,y,1,1);
      }
    });
    $('paintHint').textContent=buildings?'全マップ共通 · 消灯と点灯の絵はコピーして描き分けられます':terrain?'全マップ共通 · 絵を変えても通行条件は変わりません':player?'停止 / 歩行 1 / 歩行 2':enemy?'白は背景色':name?
      (key()==='npc'?'基本の絵 · 描き分けていない向きに使います':data[key()]?'この向き専用 · 標準に戻すと指定を解除します':'未指定 · 基本の絵または標準の向きを表示中'):'全マップ共通';
  }
  dir.onchange=pose.onchange=draw;
  function record(before){
    if(!Object.keys(base).some(k=>before[k]!==data[k])) return;
    undo.push(before);
    if(undo.length>100) undo.shift();
    redo.length=0;
    draw();
  }
  function transform(fn){
    const before={...data};
    for(const k of selected()) data[k]=fn(value(k),k);
    record(before);
  }
  $('copyDot').onclick=()=>{
    copy=value(key());
    $('pasteDot').disabled=false;
  };
  $('pasteDot').onclick=()=>transform(()=>copy);
  $('flipDot').onclick=()=>transform(s=>Array.from({length:height},(_,i)=>
    [...s.slice(i*width,(i+1)*width)].reverse().join('')).join(''));
  $('clearDot').onclick=()=>transform(s=>'0'.repeat(s.length));
  $('resetDot').onclick=()=>transform((s,k)=>name?undefined:base[k]);
  for(const [id,from,to] of [['backDot',undo,redo],['nextDot',redo,undo]]){
    $(id).onclick=()=>{
      to.push(data);
      const previous=from.pop();
      const changed=Object.keys(base).find(k=>data[k]!==previous[k]);
      if(!enemy&&data[key()]===previous[key()]){
        if(background||name) dir.value=changed;
        else dir.value=changed==='npc'?'npc':changed.slice(0,-1);
        if(!background&&!name&&changed!=='npc') pose.value=changed.at(-1);
      }
      data=previous;
      draw();
    };
  }
  function point(e){
    const r=canvas.getBoundingClientRect();
    const x=Math.floor((e.clientX-r.left)*width/r.width),y=Math.floor((e.clientY-r.top)*height/r.height);
    if(x<0||x>=width||y<0||y>=height){stroke.last=null;return;}
    const [a,b]=stroke.last??[x,y];
    const steps=Math.max(1,Math.abs(x-a),Math.abs(y-b));
    for(let j=1;j<=steps;j++){
      const i=Math.round(b+(y-b)*j/steps)*width+Math.round(a+(x-a)*j/steps);
      for(const k of stroke.keys) data[k]=value(k).slice(0,i)+color+value(k).slice(i+1);
    }
    stroke.last=[x,y];
    draw();
  }
  canvas.onpointerdown=e=>{
    if(stroke||e.button!==0) return;
    canvas.setPointerCapture(e.pointerId);
    stroke={id:e.pointerId,before:{...data},keys:selected()};
    point(e);
  };
  canvas.onpointermove=e=>{if(stroke?.id===e.pointerId) point(e);};
  canvas.onlostpointercapture=e=>{
    if(stroke?.id!==e.pointerId) return;
    record(stroke.before);
    stroke=null;
  };
  $('cancelPaint').onclick=()=>dialog.close();
  $('acceptPaint').onclick=()=>{
    save(Object.fromEntries(Object.entries(data).filter(([k,v])=>name?v!==undefined:v!==base[k])));
    dialog.close();
  };
  draw();
  dialog.showModal();
}
