import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {openingTerrainClock,terrainFrame,loadTerrainTiles,animateTerrainRow} from '../docs/reference/field.mjs';
import {advanceTalk,RETURN,openingInput,sampleInput,requestTalk} from '../docs/reference/talk.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeTerrainTiles} from './talk-helper.mjs';

test('Terrain resumes on dialogue return and one pass after menu return',()=>{
  const clock=openingTerrainClock();
  const step=action=>terrainFrame(clock,action);
  assert.ok(step());
  for(let i=0;i<5;i++)assert.equal(step(),false);
  assert.ok(step({talk:true}));
  assert.equal(step(),false);
  assert.equal(step({returned:true}),true);
  for(let images=0;images<=6;images++){
    assert.ok(step({menu:true}));
    assert.equal(step(),false);
    assert.equal(step({cancel:true,images}),false);
    for(let i=0;i<13+images*2;i++)assert.equal(step({cancel:true,images}),false);
  }
  assert.ok(step());
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: predict terrain freeze and restart across dialogue, Start and Select',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project,map=files.get('maps/4833.json');
  Object.assign(files.get('npc/4833.json')[0],{x:32,y:20});
  const page=files.get('events/4833.json').find(e=>e.page).page;
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  for(let f=1;f<=12856;f++)assert.ok(gb.frame(openingButtons(f)));
  const seed=memory.slice(),requests=[],expected=[];
  const cases=[{key:1,images:5,close:13140,hold:4},{key:1,images:5,close:13200,hold:5}];
  for(const key of [8,4])for(let images=0;images<=6;images++)cases.push({key,images,close:13140+images,hold:5});
  for(const {key,images,close,hold} of cases){
    memory.set(seed);
    const clock=openingTerrainClock(),input=openingInput(),v=new Uint8Array(8192);
    assert.ok(loadTerrainTiles(files,'4833',v));
    const speeds=[],changes=[],npcChanges=[],overlays=[];
    const open=key===1?12908:12908+images;
    let cursor=0,talk,previous=false,npcActive=false,overlay=false;
    for(let f=12857;f<=close+31;f++){
      if(f===close&&key!==1){
        // Change only the reload list after the map has been parsed.
        const at=gb.image()+6*0x4000+map.imageAddress;
        if(images<5)memory[at+images]=255;
        if(images===6)memory[at+5]=memory[at];
      }
      const raw=f>=close&&f<close+hold?(key===1?1:2):openingButtons(f,open,key);
      const keys=sampleInput(input,raw);
      const returned=talk&&Boolean(advanceTalk(talk,keys)&RETURN);
      const start=!talk&&requestTalk(input,keys);
      if(start)talk={phase:'opening',delay:5,count:0,glyphs:[0,0,0,0,...page.codes]};
      const update=terrainFrame(clock,{talk:start,returned,menu:Boolean(keys&12),cancel:Boolean(keys&2),images});
      if(update!==previous)changes.push(f);
      previous=update;
      if(update){
        cursor=animateTerrainRow(v,cursor,map.terrainAnimation);
        speeds.push(map.terrainAnimation);
      }
      gb.begin_frame(raw);
      let pc,calls=0,npc=false;
      while((pc=gb.step())>=0){
        if(pc===0x21ea)calls++;
        if(pc===0x3249)npc=true;
      }
      if(npc!==npcActive)npcChanges.push(f);
      npcActive=npc;
      assert.equal(calls,+update,'key '+key+' images '+images+' frame '+f);
      assert.equal(ram[0x439],cursor);
      // Menu graphics temporarily occupy field VRAM. Check the precise
      // overwrite interval and full restoration before animation restarts.
      const differs=!Buffer.from(video.subarray(0x1000,0x1800)).equals(v.subarray(0x1000,0x1800));
      if(differs!==overlay)overlays.push(f);
      overlay=differs;
    }
    const restart=close+(key===1?hold+4:16+images*2);
    assert.deepEqual(changes,[12857,12858,12863,open+3,restart]);
    assert.deepEqual(overlays,key===1?[]:[open+9,close+11]);
    assert.deepEqual(npcChanges.slice(-2),key===1?[open+3,restart]:[open+2,restart-1]);
    requests.push(Buffer.of(map.terrain.set,speeds.length,...speeds));
    expected.push(Buffer.of(cursor),video.slice(0x1000,0x1800));
  }
  assert.deepEqual(nativeTerrainTiles(t,files,requests),Buffer.concat(expected));
});
