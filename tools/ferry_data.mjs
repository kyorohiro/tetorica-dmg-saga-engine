import {npcSheet,actorSheet,frames} from '../docs/engine/sprites.mjs';
import {combatBytes} from '../docs/engine/combat.mjs';
import assert from 'node:assert/strict';
import {actors,exitFor,stateIds,actorKinds} from '../docs/engine/field.mjs';
import {ferry} from '../docs/engine/ferry.mjs';
import {glyphs,marks} from '../docs/engine/kana.mjs';
import {person,terrainBytes,ground,building,marker,prop} from '../docs/engine/art.mjs';

export const keys=['up','down','left','right','action','pause','step'];
export const maps=Object.keys(ferry.maps), scripts=Object.keys(ferry.scripts);
export const bits=stateIds(ferry);
export function id(list,name){
  const index=list.indexOf(name);
  assert.notEqual(index,-1,name);
  return index;
}

// Generate data only. Neither implementation supplies the other's control flow.
export function fixture(art=false,world=ferry){
  const bits=stateIds(world);
  const maps=Object.keys(world.maps),scripts=Object.keys(world.scripts);
  const rows=['#ifndef __EMSCRIPTEN__'],texts=[];
  for(const [i,name] of maps.entries()){
    const m=world.maps[name];
    assert.ok(m.rows.every(r=>r.length===m.rows[0].length));
    rows.push('static const char *rows'+i+'[]={'+m.rows.map(r=>JSON.stringify(r)).join()+'};');
  }
  rows.push('static const Map maps[]={');
  maps.forEach((name,i)=>{
    const m=world.maps[name],npcs=actors(m);
    const people=npcs.map(n=>'{'+[n.x,n.y,id(scripts,n.script),id(actorKinds,n.kind??'npc'),bits.indexOf(n.openWhen)+1,
      keys.indexOf(n.walk)+1,Number(!!(n.pixels||world.sprites?.npc))].join()+'}').join()||'{0,0,0,0,0,0,0}';
    const exits=['<','>'].map(t=>scripts.indexOf(exitFor(m,t)));
    rows.push('{rows'+i+','+[16,10,npcs.length,...exits].join()+',{'+people+'}},');
  });
  rows.push('};');
  scripts.forEach((name,i)=>{
    rows.push('static const Instruction code'+i+'[]={');
    for(const [op,a,b=0,c=0] of world.scripts[name]){
      const arg=op==='BATTLE'?(a??0):op==='WARP'?id(maps,a):op==='SAY'?texts.push(a)-1:a===undefined?0:id(bits,a);
      rows.push('{'+[op==='IF'?'IF_FLAG':op,arg,b,c].join()+'},');
    }
    rows.push('};');
  });
  rows.push('static const Instruction *scripts[]={'+(scripts.map((_,i)=>'code'+i).join()||'0')+'};');
  const {map,x,y,facing}=world.start;
  rows.push('static const unsigned char combat[]={'+combatBytes(world,bits).join()+'};');
  rows.push('static const World world={maps,scripts,'+[id(maps,map),x,y,id(keys,facing),
    bits.indexOf(world.state.bridge)+1,bits.indexOf(world.state.lamp)+1,'combat'].join()+'};');
  rows.push('#endif');
  if(art) rows.push(artData(texts,world));
  return rows.join('\n');
}

// Static brush strokes for each type of terrain, never a rendered map.
function artData(texts,world){
  const rows=[],strokes=[];
  function brush(paint){
    const start=strokes.length;
    paint((...rect)=>strokes.push('{'+rect.join()+'}'));
    return '{'+start+','+(strokes.length-start)+'}';
  }
  const land=[];
  for(const t of '.~Tf:<>='){
    const variants=Array.from({length:11},(_,seed)=>brush(box=>ground(box,0,0,t,seed,false)));
    land.push("['"+t+"']={"+variants.join()+'}');
  }
  const shore=Array.from({length:11},(_,seed)=>brush(box=>ground(box,0,0,'~',seed,true)));
  const houses=['H','L','L'].map((t,i)=>brush(box=>building(box,0,0,t,i===2)));
  rows.push('static const Rect strokes[]={'+strokes.join(',\n')+'};',
    'static const Brush land[128][11]={'+land.join(',\n')+'};',
    'static const Brush shore[]={'+shore.join()+'}, houses[]={'+houses.join()+'};');
  const portraits=Object.values(world.maps).map(m=>
    '{'+(actors(m).map(n=>'{'+npcSheet(world,n).data.join()+'}').join()||'{0}')+'}');
  rows.push('#ifndef __EMSCRIPTEN__','static const uint8_t terrain_art[]={'+terrainBytes(world).join()+'};',
    'static const uint8_t portraits[][MAX_ACTORS][64]={'+portraits.join()+ '};','#endif');
  rows.push('static const uint8_t npc_views[][64]={'+keys.slice(0,4).map(d=>'{'+person(d,true).data.join()+'}').join()+'};');
  const sprites=frames.map(key=>actorSheet(world,key));
  for(const kind of actorKinds.slice(1)) sprites.push(prop(kind,false),prop(kind,true));
  rows.push('static const uint8_t sprites[][64]={'+sprites.map(s=>'{'+s.data.join()+'}').join(',\n')+'};',
    'static const uint8_t icon[]={'+marker().data.join()+'};');
  const font={...glyphs,...marks},chars=Object.keys(font);
  rows.push('static const uint8_t glyph[][8]={'+Object.values(font).map(bits=>
    '{'+bits.match(/../g).map(pair=>parseInt(pair,16)).join()+'}').join(',\n')+'};',
    'enum { FIRST_MARK='+Object.keys(glyphs).length+' };');
  const lines=texts.map(text=>{
    const bytes=[...text.replaceAll(' ','　').normalize('NFD')].map(c=>c==='\n'?254:id(chars,c));
    return '(const uint8_t[]){'+bytes.join()+',255}';
  });
  rows.push('#ifndef __EMSCRIPTEN__','static const uint8_t *const messages[]={'+(lines.join(',\n')||'0')+'};','#endif');
  return rows.join('\n');
}
