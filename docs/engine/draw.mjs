import {npcSheet,actorSheet} from './sprites.mjs';
import {person,drawTerrain,ground,building,marker,prop} from './art.mjs';
import {tiles,video,raster} from './video.mjs';
import {dialogue} from './kana.mjs';
import {position,actors,tileAt,bridgeOpen,lampLit,enabled} from './field.mjs';

// Distance in whole pixels along one adjacent-cell move.
export function walkPose(previous,current,pixels,foot){
  return {
    x:previous.x*16+(current.x-previous.x)*pixels,
    y:previous.y*16+(current.y-previous.y)*pixels,
    progress:pixels,stride:pixels>=2 && pixels<14?foot+1:0
  };
}

// The player position is the top left of a 16 px sprite, in world pixels.
export function camera(map,player){
  const offset=(pos,size,view)=>Math.max(0,Math.min(pos+8-view/2,size*16-view));
  return {
    x:offset(player.x,map.rows[0].length,160),
    y:offset(player.y,map.rows.length,144)
  };
}

export function background(world,s){
  const map=world.maps[s.map];
  const sheet=tiles(map.rows[0].length*2,map.rows.length*2);
  const {box}=sheet;
  const buildings=[];
  map.rows.forEach((row,j)=>[...row].forEach((_,i)=>{
    const t=tileAt(world,s,i,j),x=i*16,y=j*16;
    const seed=(i*7+j*13+i*j)%11;

    if(world.terrain?.[t]) drawTerrain(box,x,y,world.terrain[t]);
    else ground(box,x,y,t,seed,i>0 && tileAt(world,s,i-1,j)!=='~');
    if((t==='H'||t==='L') && row[i-1]!==t && map.rows[j-1]?.[i]!==t){
      buildings.push({x,y,t});
    }
  }));
  for(const {x,y,t} of buildings){
    const lit=lampLit(world,s);
    const pixels=world.buildings?.[t==='H'?'house':lit?'lit':'unlit'];
    if(pixels) drawTerrain(box,x,y,pixels,32);
    else building(box,x,y,t,lit);
  }
  return sheet;
}

function scene(world,s){
  const v=video();
  v.upload(tiles(1,1)); // Unwritten map entries point to blank tile 0.
  v.mapTiles(v.bg,background(world,s));
  const npc=v.upload(actorSheet(world,'npc'));
  const hero={};
  for(const dir of ['up','down','left','right']) hero[dir]=[0,1,2].map(step=>v.upload(actorSheet(world,dir+step)));
  const icon=v.upload(marker());
  const props={};
  const portraits=[];
  for(const [index,n] of actors(world.maps[s.map]).entries()){
    const {kind}=n;
    if(n.pixels) portraits[index]=v.upload(npcSheet(world,n));
    if(kind&&kind!=='npc'&&!props[kind]) props[kind]=[false,true].map(open=>v.upload(prop(kind,open)));
  }
  const views={};
  if(!world.sprites?.npc&&actors(world.maps[s.map]).some(n=>!n.pixels&&(n.kind??'npc')==='npc'))
    for(const d of ['up','down','left','right']) views[d]=v.upload(person(d,true));
  if(s.dialogue){
    const windowTiles=tiles(20,6);
    dialogue(windowTiles.box,s.dialogue);
    v.mapTiles(v.win,windowTiles);
    v.wy=100;
  }
  return {v,npc,hero,icon,props,portraits,views};
}

// Rebuild tile data only when map content changes. Walking updates SCX/SCY and OAM.
export function renderer(world){
  let previous, assets;
  return (s,player={x:s.x*16,y:s.y*16})=>{
    const map=world.maps[s.map];
    const key=[map,bridgeOpen(world,s),lampLit(world,s),s.dialogue];
    if(!previous || key.some((value,i)=>value!==previous[i])){
      assets=scene(world,s);
      previous=key;
    }
    const {v,npc,hero,icon,props,portraits,views}=assets;
    const origin=camera(map,player);
    v.scx=origin.x;
    v.scy=origin.y;
    for(let i=0;i<4;i++){
      const dx=i%2*8,dy=(i>>1)*8;
      v.object(i,player.x-origin.x+dx,player.y-origin.y+dy,hero[s.facing][player.stride??0][i]);
    }
    actors(map).forEach((n,index)=>{
      const slot=4+6*index,now=position(n,s,index);
      const before=position(n,{away:s.away^s.moved},index),remaining=16-(player.progress??16);
      const x=now.x*16+(before.x-now.x)*remaining-origin.x;
      const y=now.y*16+(before.y-now.y)*remaining-origin.y;
      const sprite=props[n.kind]?.[n.openWhen&&enabled(s,n.openWhen)?1:0]??portraits[index]??views[s.look?.[index]]??npc;
      for(let i=0;i<4;i++) v.object(slot+i,x+(i%2)*8,y+(i>>1)*8,sprite[i]);
      if(props[n.kind]) return;
      v.object(slot+4,x+4,y-11,icon[0]);
      v.object(slot+5,x+4,y-3,icon[1]);
    });
    return v;
  };
}

export function display(ctx,world){
  const build=renderer(world), image=ctx.createImageData(160,144);
  return (s,player)=>{
    const v=build(s,player);
    raster(v,image.data);
    ctx.putImageData(image,0,0);
    return v;
  };
}
