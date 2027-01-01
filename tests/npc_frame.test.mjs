import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {stepDown,npcFrame,openingNpcState,openingField,npcMovementDifference} from '../docs/reference/field.mjs';
import {advanceNpcTalk,compareNpcTalk,faceSpeaker,frontSpeaker,reserveTalk} from '../docs/reference/talk.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {nativeFrames,nativeOpening} from './talk-helper.mjs';

const snapshot=r=>Buffer.concat([r.subarray(160,162),r.subarray(192,208),
  r.subarray(0x600,0x700),r.subarray(4096,8192)]);

test('NPC frame: finish an existing walk before allowing another draw to start a step',t=>{
  const r=new Uint8Array(8192),table=new Uint8Array(256);
  r.fill(128,0x600,0x700);
  r.fill(0,0x600,0x610);
  r[0x600]=8;r[0x601]=240;r[0x602]=5;
  r[0x1000+5*64+7]=128;
  const trace=nativeFrames(t)(r,table,18);
  for(let i=0;i<18;i++){
    const draw=npcFrame(r,table);
    assert.equal(draw.decision,i===1?'accepted':'busy');
    assert.deepEqual(snapshot(r),trace(i));
    assert.equal(r[0x600],7);
    assert.equal(r[0x602],i===17?6:5);
    assert.equal(r[0x603],i===17?0:i);
    assert.equal(r[0x1000+64*(i?6:5)+7],128);
  }
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: predict all NPC slots from one field snapshot per run',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const native=nativeFrames(t);
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const image=project.assemble(),table=project.files.get('banks/0F.bin');
  for(const close of [0,13140,13200]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const start=close?close+8:12911;
    for(let f=1;f<start;f++)assert.ok(gb.frame(close&&f>=close&&f<close+4?1:openingButtons(f,close?12908:0)));
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const model=ram.slice(),count=2048,trace=native(model,table,count);
    const moved=new Set();
    for(let i=0;i<count;i++){
      const draw=npcFrame(model,table);
      if(draw?.decision==='accepted')moved.add(draw.slot);
      assert.ok(gb.frame(0));
      const expected=snapshot(ram);
      assert.deepEqual(snapshot(model),expected,'JS frame '+(start+i));
      assert.deepEqual(trace(i),expected,'C frame '+(start+i));
    }
    assert.deepEqual([...moved].sort(),[0,1,2,3]);
  }
});

test('Opening movement initialization wraps DIV and preserves empty slots',t=>{
  const field={cells:new Uint8Array(4096),terrain:new Uint8Array(4096),attributes:new Uint8Array(32),
    links:[],actors:[{slot:16,x:63,y:63,fixed:true,direction:2,pose:1,imageSlot:3,event:8,type:1,condition:{bit:5}}]};
  const model=openingNpcState(field,254);
  assert.equal(model[0xa1],0);
  assert.equal(model[0x6f0],127);
  assert.deepEqual(Buffer.from(model),nativeOpening(t,field,254));
  const other=model.slice();
  other[0x601]=1;
  other[0x6f7]=16;
  assert.equal(npcMovementDifference(model,other),undefined);
  other[0x6f5]++;
  assert.equal(npcMovementDifference(model,other),0x6f5);
});

test('Rev 0: initialize NPCs from Files and boot DIV without copying WRAM',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const native=nativeFrames(t),table=project.files.get('banks/0F.bin');
  for(const edited of [false,true]){
    if(edited)Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
    const field=openingField(project.files),model=openingNpcState(field,240);
    const seed=nativeOpening(t,field,240);
    assert.deepEqual(seed,Buffer.from(model));
    const count=2048,trace=native(seed,table,count);
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    for(let f=1;f<=12862;f++){
      assert.ok(gb.frame(f<=12840?openingButtons(f):0));
      if(f===5||f===1782||f===1783)assert.deepEqual([...ram.slice(160,162)],[240,f<1783?241:242]);
    }
    for(const {index} of field.links)assert.equal(model[0x500+index],ram[0x500+index]);
    assert.equal(npcMovementDifference(model,ram),undefined);
    for(let i=0;i<count;i++){
      npcFrame(model,table);
      assert.ok(gb.frame(0));
      assert.equal(npcMovementDifference(model,ram),undefined,'WRAM offset at frame '+(12863+i));
      assert.deepEqual(trace(i),snapshot(model),'C frame '+(12863+i));
    }
  }
});

test('Facing preserves pose, except pose 3 which keeps its original direction',t=>{
  const native=nativeFrames(t),table=new Uint8Array(256).fill(1);
  for(let dir=0;dir<4;dir++)for(const pose of [2,3]){
    const ram=new Uint8Array(8192);
    ram[0x436]=dir;
    ram[0x605]=0xa0+pose;
    const trace=native(ram,table,1,{slot:0,length:1,keys:[1]});
    faceSpeaker(ram,0);
    assert.equal(ram[0x605],pose===3?0xa3:[0x52,2,0xf2,0xa2][dir]);
    assert.equal(trace(0)[18+5],ram[0x605]);
  }
});

test('Rev 0: carry Files movement through reservation, dialogue and return with two closing times',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const native=nativeFrames(t),table=project.files.get('banks/0F.bin');
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  for(const close of [13140,13200]){
    const field=openingField(project.files),model=openingNpcState(field,240);
    field.cells=model.subarray(4096);
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    for(let f=1;f<12910;f++){
      assert.ok(gb.frame(openingButtons(f,12908)));
      if(f<12863)continue;
      stepDown(field,f===12863);
      npcFrame(model,table);
      assert.equal(npcMovementDifference(model,ram),undefined);
    }
    model[0x42c]=field.player.x;
    model[0x42d]=field.player.y;
    model[0x434]=field.player.mask;
    const speaker=frontSpeaker(model);
    assert.equal(speaker.slot,0);
    const talk=reserveTalk(field,project.files.get('events/4833.json'),[[0,0,0,0]],speaker);
    const p={model,table,talk,slot:speaker.slot};
    const keys=Array.from({length:close+49-12910},(_,i)=>{
      const f=i+12910;
      return f>=close&&f<close+4?1:openingButtons(f,12908);
    });
    const trace=native(model,table,keys.length,{keys,slot:0,length:talk.glyphs.length});
    assert.equal(model[0x605],0xa2);
    for(const [i,key] of keys.entries()){
      const f=12910+i;
      advanceNpcTalk(p,f,key);
      assert.ok(gb.frame(key));
      compareNpcTalk(p,f,ram);
      assert.equal(p.mismatch,undefined);
      assert.deepEqual(trace(i),snapshot(model),'C frame '+f);
      if(f<close+8)assert.deepEqual([model[0x605],model[0x601]],[0x52,254]);
      if(i===1){
        assert.equal(model[0x1000],0xf7);
        assert.equal(model[0x109f],0xfe);
        const changed=ram.slice();
        changed[0x109f]^=1;
        assert.equal(npcMovementDifference(model,changed),0x109f);
      }
    }
    assert.equal(p.resume,close+8);
    assert.equal(p.arrival,close+22);
  }
});
