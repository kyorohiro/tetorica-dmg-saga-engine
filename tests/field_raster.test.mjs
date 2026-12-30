import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {terrainKeys} from '../docs/engine/art.mjs';
import {npcSheet,frames,actorPixels,actorSheet,enemyPixels} from '../docs/engine/sprites.mjs';
import {ferry} from '../docs/engine/ferry.mjs';
import {start,input} from '../docs/engine/field.mjs';
import {background,renderer,walkPose} from '../docs/engine/draw.mjs';
import {pixel,video,raster} from '../docs/engine/video.mjs';

import {createFerry} from '../docs/engine/wasm.mjs';
import {parseProject} from '../docs/engine/project.mjs';
import {fixture} from '../tools/ferry_data.mjs';

const route='aaaaadu'+'r'.repeat(19)+'uaaaa'+'l'.repeat(19)+'uaa';
const controls={u:'up',d:'down',l:'left',r:'right',a:'action',p:'pause',s:'step'};
function* walk(wasm,world=ferry,path=route,goal='report'){
  const s=start(world),draw=renderer(world);
  yield ['start',draw(s)];
  let foot=0;
  for(const [i,key] of [...path].entries()){
    const {map,x,y}=s;
    input(world,s,controls[key]);
    if(wasm){
      wasm.send(controls[key]);
      assert.ok(wasm.check(s),'WASM state after input '+i);
    }
    const label=i+' '+key+' '+s.map;
    if(s.map===map && (x!==s.x || y!==s.y)){
      foot=1-foot;
      for(let p=1;p<16;p++){
        yield [label+' +'+p,draw(s,walkPose({x,y},s,p,foot)),p];
      }
    }
    yield [label,draw(s)];
  }
  assert.equal(s.flags[goal],true);
}

function* edges(){
  const v=video();
  for(let i=0;i<v.vram.length;i++) v.vram[i]=(i*37+(i>>3))&255;
  v.scx=255;
  v.scy=249;
  for(let i=0;i<40;i++){
    const x=[-7,3,2,2,6,154,159,70,75,96,123,132][i%12];
    v.object(i,x,Math.floor(i/12)*47-1,i+1,(i%8)<<5);
  }
  for(const wy of [0,1,100,143,144,255]){
    v.wy=wy;
    yield ['overlap, flip, clipping and wrap WY='+wy,v];
  }
}

const cc=process.env.CC||'cc';
test('C99 raster matches JS at every field pixel',{
  skip:spawnSync(cc,['--version']).error?.code==='ENOENT'?'needs a C compiler':false
},t=>{
  const dir=mkdtempSync(join(tmpdir(),'field-video-'));
  try {
    const bin=join(dir,'raster');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','-Iengine',
      'engine/video.c','tests/field_raster.c','-o',bin]);
    const pixels=160*144, frames=[];
    function capture([label,v]){
      // Copy now: the field reuses OAM during scrolling.
      const data=Buffer.concat([Buffer.from([v.scx,v.scy,v.wy]),v.vram,v.oam]);
      frames.push({label,data,rgba:raster(v)});
    }
    for(const frame of walk()) capture(frame);
    const fieldCount=frames.length;
    for(const frame of edges()) capture(frame);
    const size=frames.length*pixels;
    const output=execFileSync(bin,[],{input:Buffer.concat(frames.map(f=>f.data)),maxBuffer:size+1024});
    assert.equal(output.length,size);
    frames.forEach(({label,rgba},index)=>{
      for(let p=0;p<pixels;p++){
        const c=output[index*pixels+p], j=p*4;
        if(c!==rgba[j] || c!==rgba[j+1] || c!==rgba[j+2] || rgba[j+3]!==255)
          assert.fail(label+' at ('+p%160+','+Math.floor(p/160)+') C='+c+' JS='+rgba.slice(j,j+4));
      }
    });
    // A second executable receives only the input keys at runtime.
    writeFileSync(join(dir,'ferry.h'),fixture(true));
    const demo=join(dir,'ferry');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','-Iengine','-I'+dir,
      'engine/field.c','engine/video.c','engine/ferry.c','-o',demo]);
    const native=execFileSync(demo,['--frames'],{input:route,maxBuffer:size});
    assert.equal(native.length,fieldCount*pixels);
    for(let i=0;i<native.length;i++) if(native[i]!==output[i]){
      const frame=Math.floor(i/pixels), p=i%pixels;
      assert.fail(frames[frame].label+' at ('+p%160+','+Math.floor(p/160)+') standalone='+native[i]+' expected='+output[i]);
    }
    const header=Buffer.from('P5\n160 144\n255\n');
    const pgm=execFileSync(demo,[],{input:'p a s s'});
    assert.deepEqual(pgm.subarray(0,header.length),header);
    // Pause, talk, step HAS, step SAY = the first automatic dialogue.
    assert.ok(pgm.subarray(header.length).equals(output.subarray(pixels,2*pixels)));
    t.diagnostic(fieldCount+' field frames, '+(frames.length-fieldCount)+' edge cases, '+size+' pixels');
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('published WASM follows JS inputs, video memory and pixels',async()=>{
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'));
  let count=0;
  for(const [label,v,progress] of walk(wasm)){
    const {video,pixels}=wasm.frame(progress);
    for(const k of ['scx','scy','wy','tileCount']) assert.equal(video[k],v[k],label+' '+k);
    for(const k of ['vram','oam']) assert.ok(Buffer.from(v[k]).equals(video[k]),label+' '+k);
    const rgba=raster(v);
    const diff=pixels.findIndex((g,i)=>rgba[i*4]!==g);
    assert.equal(diff,-1,label+' first different pixel');
    count++;
  }
  assert.equal(count,624);
  wasm.send('reset');
  assert.ok(wasm.check(start(ferry)));
});

test('2bpp character sheets round-trip and projects reject invalid pixels',()=>{
  for(const key of frames){
    const sprites={[key]:actorPixels(key)};
    assert.deepEqual(actorSheet({sprites},key).data,actorSheet({},key).data);
  }
  for(const sprite of ['rock','crab']) assert.match(enemyPixels(sprite),/^[0-3]{512}$/);
  for(const sprites of [{npc:'0'},{up3:'1'.repeat(256)},{down0:'4'.repeat(256)}])
    assert.throws(()=>parseProject(JSON.stringify({...ferry,sprites})),/ドット絵/);
});

for(const [example,path,goal,count,custom] of [
  ['ferry',route,'report',624],
  ['key','aa'+'lluaaaa'+'rruaa'+'lua','unlocked',78,true],
  ['seed','aa'+'r'.repeat(7)+'uaa'+'l'.repeat(7)+'uaa','delivered',233],
  ['key','aa'+'lluaaaa'+'rruaa'+'lua','unlocked',78]
]) test(example+(custom?' with custom sprites':'')+' story: JS, C99 and WASM agree at every frame',{
  skip:spawnSync(cc,['--version']).error?.code==='ENOENT'?'needs a C compiler':false
},async()=>{
  const world=parseProject(readFileSync('docs/engine/'+example+'.json','utf8'));
  if(example==='ferry'){
    const river=world.maps.river;
    river.npcs=[river.npc,{name:'村人',script:'guard',x:2,y:6,walk:'down'}];
    delete river.npc;
    river.npcs[1].views={up:'3'+actorPixels('npc','up').slice(1),down:'2'+actorPixels('npc').slice(1)};
    world.buildings={house:'0123'.repeat(256),unlit:'2'.repeat(1536),lit:'0'.repeat(1535)+'1'};
    parseProject(JSON.stringify(world));
  }
  if(custom){
    world.terrain=Object.fromEntries(terrainKeys.map((key,i)=>[key,
      Array.from({length:256},(_,j)=>(j+(j>>4)+i+(j>>7))%4).join('')]));
    const list=world.maps.wood.npcs;
    list[0].pixels=actorPixels('npc');
    assert.throws(()=>parseProject(JSON.stringify(world)),/wood.npcs/);
    delete list[0].pixels;
    const villager={name:'村人',x:5,y:6,script:'door'};
    list.push(villager);
    for(const invalid of ['1'.repeat(255),'4'.repeat(256)]){
      villager.pixels=invalid;
      assert.throws(()=>parseProject(JSON.stringify(world)),/wood.npcs/);
    }
    villager.pixels='2'.repeat(12)+actorPixels('npc').slice(12);
    const countTiles=()=>renderer(world)(start(world)).tileCount;
    const unique=countTiles();
    list.push({...villager,x:6});
    assert.equal(countTiles(),unique);
    list.at(-1).pixels='1'+villager.pixels.slice(1);
    assert.equal(countTiles(),unique+1);
    world.sprites=Object.fromEntries(frames.map((key,i)=>[key,'3'.repeat(i+1)+actorPixels(key).slice(i+1)]));
    parseProject(JSON.stringify(world));
  }
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
  const dir=mkdtempSync(join(tmpdir(),'seed-'));
  try {
    writeFileSync(join(dir,'ferry.h'),fixture(true,world));
    const bin=join(dir,'field');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','-I'+dir,
      'engine/field.c','engine/video.c','engine/ferry.c','-o',bin]);
    const frames=execFileSync(bin,['--frames'],{input:path,maxBuffer:count*160*144});
    let offset=0;
    for(const [label,v,progress] of walk(wasm,world,path,goal)){
      const {pixels,video}=wasm.frame(progress);
      const rgba=raster(v);
      assert.deepEqual(video.vram,v.vram,label);
      assert.deepEqual(video.oam,v.oam,label);
      assert.equal(pixels.findIndex((g,i)=>g!==rgba[i*4]||g!==frames[offset+i]),-1,label);
      offset+=pixels.length;
    }
    assert.equal(offset,count*160*144);
    assert.equal(offset,frames.length);
    wasm.send('reset');
    assert.ok(wasm.check(start(world)));
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('terrain overrides are limited to single-cell background patterns',()=>{
  for(const terrain of [{H:'0'.repeat(256)},{T:'3'.repeat(255)},{'~':'4'.repeat(256)}])
    assert.throws(()=>parseProject(JSON.stringify({...ferry,terrain})),/地形/);
});

test('custom water gives way to bridge art only after the pass',async()=>{
  const world=parseProject(JSON.stringify({...ferry,terrain:{'~':'1'.repeat(256),'=':'3'.repeat(256)}}));
  const wasm=await createFerry(readFileSync('docs/engine/ferry.wasm'),world);
  const s=start(world),draw=renderer(world);
  function check(shade){
    const sheet=background(world,s);
    assert.equal(pixel(sheet.data,10*sheet.cols+16,0,0),shade);
    assert.deepEqual(wasm.frame(0).video.vram,draw(s).vram);
  }
  check(1);
  for(const key of 'aaaaa'){
    input(world,s,controls[key]);
    wasm.send(controls[key]);
  }
  check(3);
});

test('tower art changes with the lamp flag and stays inside its footprint',()=>{
  const buildings={house:'1'.repeat(1024),unlit:'2'.repeat(1536),lit:'0'.repeat(1535)+'3'};
  const w=parseProject(JSON.stringify({...ferry,buildings}));
  const sample=(s,x,y)=>{
    const sheet=background(w,s);
    return pixel(sheet.data,(y>>3)*sheet.cols+(x>>3),x,y);
  };
  const s=start(w);
  assert.equal(sample(s,63,63),1);
  s.map='cape';
  assert.equal(sample(s,159,79),2);
  const edge=sample(s,160,47);
  s.flags.light=true;
  assert.equal(sample(s,128,32),0);
  assert.equal(sample(s,159,79),3);
  assert.equal(sample(s,160,47),edge);
  for(const invalid of [{house:buildings.lit},{lit:buildings.house},{unlit:'4'.repeat(1536)},{castle:''}])
    assert.throws(()=>parseProject(JSON.stringify({...ferry,buildings:invalid})),/建物/);
});

test('per-direction art overrides individual and shared sheets without changing legacy artwork',()=>{
  const w=structuredClone(ferry), n=w.maps.river.npc;
  const tilesFor=shade=>actorSheet({},'npc',shade.repeat(256)).data;
  w.sprites={npc:'1'.repeat(256)};
  n.pixels='2'.repeat(256);
  n.views={left:'3'.repeat(256)};
  const copy=parseProject(JSON.stringify(w));
  assert.deepEqual(copy.maps.river.npc.views,n.views);
  assert.deepEqual(npcSheet(w,n,'left').data,tilesFor('3'));
  assert.deepEqual(npcSheet(w,n,'right').data,tilesFor('2'));
  delete n.pixels;
  assert.deepEqual(npcSheet(w,n,'right').data,tilesFor('1'));
  delete w.sprites;
  assert.deepEqual(npcSheet(w,n,'right').data,actorSheet({},'npc',actorPixels('npc','right')).data);
  for(const invalid of [{north:n.views.left},{up:'0'.repeat(255)},{down:'4'.repeat(256)},null]){
    n.views=invalid;
    assert.throws(()=>parseProject(JSON.stringify(w)),/river.npcs/);
  }
});
