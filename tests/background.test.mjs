import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {openingField,placeBackground} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeBackground} from './talk-helper.mjs';

test('Background strips wrap within the tile map and preserve unseen cells',t=>{
  const terrain=new Uint8Array(4096);
  terrain.set([63,3]);
  const requests=[],expected=[];
  for(const layer of [0,32])for(const strip of ['row','column','view']){
    const before=new Uint8Array(1024).fill(255),bg=before.slice();
    const request={x:255,y:0,offset:990,layer,strip,before};
    requests.push(request);
    placeBackground(bg,terrain,request);
    const first=layer?4:0;
    assert.deepEqual([...bg.slice(990,992)],[first,first+1]);
    assert.equal(bg[1023],first+3);
    assert.equal(bg[960],strip==='column'?255:layer?124:8);
    assert.equal(bg[962],strip==='column'?255:layer?4:12);
    assert.equal(bg[30],strip==='row'?255:first);
    assert.equal(bg.filter(v=>v!==255).length,4*({row:11,column:9,view:99})[strip]);
    expected.push(bg);
  }
  assert.deepEqual(nativeBackground(t,terrain,requests),Buffer.concat(expected));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: compare initial background, layer masks and all four scrolling edges',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {terrain}=openingField(project.files);
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const bg=memory.subarray(gb.video_ram()+0x1800,gb.video_ram()+0x1c00);
  const requests=[],expected=[];
  function compare(args,before){
    const copy=before.slice();
    placeBackground(copy,terrain,args);
    assert.deepEqual(copy,bg,JSON.stringify(args));
    requests.push({...args,before});
    expected.push(bg.slice());
  }
  function until(target){
    for(let i=0;i<300000;i++){
      const pc=gb.step();
      if(pc===target)return;
      if(pc<0)gb.begin_frame(0);
    }
    assert.fail('Unreached PC '+target.toString(16));
  }
  for(let f=1;f<12826;f++)assert.ok(gb.frame(openingButtons(f)));
  gb.begin_frame(openingButtons(12826));
  until(0x20d7);
  const seed=memory.slice();
  for(const layer of [0,32])for(const [x,y,offset] of [[26,15,0],[253,254,990],[60,61,960]]){
    memory.set(seed);
    r[0x42c]=x;r[0x42d]=y;r[0x43c]=layer;
    r[0x449]=offset&255;r[0x44a]=0x98+(offset>>8);
    bg.fill(0xaa);
    const before=bg.slice();
    until(0x2103);
    compare({x,y,offset,layer},before);
  }
  memory.set(seed);
  while(gb.step()>=0){}
  for(let f=12827;f<=12840;f++)assert.ok(gb.frame(openingButtons(f)));
  const ready=memory.slice();
  for(const [button,x,y,offset,strip] of [
    [16,37,15,22,'column'],[32,25,15,30,'column'],
    [64,26,14,960,'row'],[128,26,24,576,'row']
  ]){
    memory.set(ready);
    const before=bg.slice();
    for(let f=12841;f<=12865;f++)assert.ok(gb.frame(button));
    compare({x,y,offset,strip},before);
  }
  assert.deepEqual(nativeBackground(t,terrain,requests),Buffer.concat(expected));
});
