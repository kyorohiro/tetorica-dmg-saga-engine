import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {drawNpcSprites,scrollNpcSprites} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeRender,nativeScroll} from './talk-helper.mjs';

test('NPC scroll keeps player, unused entries and tile attributes intact',t=>{
  const r=new Uint8Array(8192);
  r[0x43d]=3;r[0x47f]=32;
  r.fill(4,0,512);
  const input=[Uint8Array.of(0,8),r.slice()];
  scrollNpcSprites(r,0,8);
  for(let i=0;i<512;i++){
    const j=i%256;
    assert.equal(r[i],j>=16&&j<32&&j%4===1?244:4);
  }
  assert.deepEqual(nativeScroll(t,input),Buffer.from(r.slice(0,512)));
});

test('Two pages use opposite X and attribute order and independent row priority',t=>{
  const bank=new Uint8Array(1024),r=new Uint8Array(8192);
  r.fill(128,0x600,0x700);
  r.set([0,0,0,0,0,0x51,32,0,16],0x600);
  bank.set([1,2,3,4,5,6,32,64],160);
  const input=r.slice();
  drawNpcSprites(r,bank);
  assert.deepEqual([...r.slice(16,20)],[17,4,21,192]);
  assert.deepEqual([...r.slice(272,276)],[18,3,22,160]);
  assert.equal(r[27],0);
  assert.deepEqual(nativeRender(t,bank,[input]),Buffer.from(r.slice(0,512)));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: NPC sprite buffers through four walking directions and every scroll phase',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=new Uint8Array(memory.buffer,gb.work_ram(),8192);
  const scroll=new Uint8Array(memory.buffer,gb.scroll_shadow(),2);
  for(let f=1;f<=12840;f++)assert.ok(gb.frame(openingButtons(f)));
  function until(target){
    for(;;){
      const pc=gb.step();
      assert.ok(pc>=0);
      if(pc===target)return;
    }
  }
  const inputs=[],expected=[];
  function compare(){
    const model=r.slice();
    inputs.push(scroll.slice(),model.slice());
    scrollNpcSprites(model,...scroll);
    if(r[0x43d]){
      do{until(0x3619);}while((gb.source_address()&255)<r[0x47f]);
    }else until(0x35e0);
    assert.deepEqual(model.subarray(0,512),r.subarray(0,512));
    expected.push(r.slice(0,512));
  }
  const bank=project.files.get('banks/01.bin'),frames=[],buffers=[];
  function render(){
    frames.push(r.slice());
    const model=r.slice();
    drawNpcSprites(model,bank);
    until(0x35dc);
    assert.deepEqual(model.subarray(0,512),r.subarray(0,512));
    buffers.push(r.slice(0,512));
  }
  const ready=memory.slice();
  let seed;
  // Up has no final field draw in this window.
  for(const [button,dx,dy,steps] of [[128,0,-1,16],[64,0,1,15],[32,1,0,16],[16,-1,0,16]]){
    memory.set(ready);
    for(let f=12841;f<12863;f++)assert.ok(gb.frame(button));
    for(let i=0;i<=steps;i++){
      gb.begin_frame(i<=5?button:0);
      until(0x344b);
      if(!seed)seed=memory.slice();
      render();
      compare();
      assert.equal(r[16],96+dy*i);
      assert.equal(r[17],96+dx*i);
      assert.equal(r[272],r[16]);
      assert.equal(r[273],r[17]+1);
      while(gb.step()>=0){}
    }
    if(button===64){
      gb.begin_frame(0);
      let pc;
      while((pc=gb.step())>=0)assert.notEqual(pc,0x344b);
      assert.deepEqual([r[0x43d],r[0x443],r[0x442]],[0,5,0x12]);
    }
  }
  for(const count of [0,1,9])for(let dir=1;dir<=4;dir++)for(let phase=0;phase<16;phase++){
    memory.set(seed);
    for(let i=0;i<16;i++){
      const p=0x600+i*16;
      r.set([i<count?26+i:128,0,16,0,0,0,0],p);
    }
    r[0x43d]=dir;
    render();
    assert.equal(r[0x47f],16*(count+1));
    scroll.set([0x70+phase,0xf0+phase]);
    compare();
  }
  for(let pose=0;pose<8;pose++)for(let dir=0;dir<4;dir++)for(let layer=0;layer<4;layer++){
    memory.set(seed);
    for(let i=0;i<16;i++){
      r.set([26+i%10,0,16,0,0,pose+dir*16,layer*16,0,(i%8)*16],0x600+i*16);
    }
    render();
  }
  assert.deepEqual(nativeRender(t,bank,frames),Buffer.concat(buffers));
  assert.deepEqual(nativeScroll(t,inputs),Buffer.concat(expected));
});
