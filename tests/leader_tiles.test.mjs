import {lcdComparison} from './lcd-helper.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {drawLeaderSprites,loadLeaderTiles} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeLeaderTiles,nativePages} from './talk-helper.mjs';

test('Leader tiles: fifth slot, bounded scan and invalid image',t=>{
  const images=new Uint8Array(16384),tiles=new Uint8Array(16384);
  const files=new Map([['banks/0D.bin',images],['banks/03.bin',tiles]]);
  const r=new Uint8Array(8192),v=new Uint8Array(257),parties=[];
  r[0x2a0]=0xe4;
  for(let i=0;i<4;i++)r[0x206+32*i]=16;
  r[0x284]=7;
  images[0x2b77]=63;
  images[0x2b78]=64;
  tiles.fill(42,63*256);
  const run=()=>{
    parties.push(r.slice(0x200,0x2a1));
    return loadLeaderTiles(r,files,v);
  };
  assert.deepEqual(run(),{slot:4,id:7,image:63});
  assert.equal(v[256],0);
  assert.ok(v.subarray(0,256).every(b=>b===42));
  r[0x286]=16;
  assert.equal(run(),null);
  r[0x286]=0;r[0x284]=8;
  assert.equal(run(),null);
  assert.deepEqual(nativeLeaderTiles(t,files,parties),Buffer.from([5,...v.subarray(0,256),0,0]));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: party order and image lookup through 00:1F23 to VRAM',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const image=readFileSync(rom);
  const {files}=await importProject(new Blob([image]));
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(image,gb.image());
  assert.ok(gb.boot());
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const v=memory.subarray(gb.video_ram(),gb.video_ram()+256);
  for(let f=1;f<12323;f++)assert.ok(gb.frame(openingButtons(f)));
  function until(pc){
    for(let n=0;n<100000;n++){
      const at=gb.step();
      if(at===pc)return;
      if(at<0)gb.begin_frame(0);
    }
    assert.fail('Did not reach '+pc.toString(16));
  }
  gb.begin_frame(openingButtons(12323));
  until(0x1f23);
  const seed=memory.slice(),parties=[],expected=[],seen=new Set();
  function compare(){
    const model=new Uint8Array(256);
    const {slot,id,image}=loadLeaderTiles(r,files,model);
    if(parties.length) v.set(model.map(b=>b^255));
    parties.push(r.slice(0x200,0x2a1));
    until(0x1f37);
    assert.equal(gb.source_address(),0xc204+32*slot);
    until(0x1f42);
    assert.equal(gb.rom_bank(),13);
    assert.equal(gb.source_address(),0x6b70+id);
    until(0x1f4e);
    assert.equal(gb.rom_bank(),3);
    assert.equal(gb.source_address(),0x4000+image*256);
    assert.equal(gb.destination(),0x8000);
    assert.equal(gb.byte_count(),256);
    until(0x1f54);
    assert.deepEqual(v,model);
    expected.push(Buffer.from([slot+1,...v]));
    seen.add(image);
  }
  compare();
  // Follow the unmodified opening through the first walking sprite DMA.
  const openingTiles=v.slice();
  let firstDma=false;
  for(let f=12323;f<=12864;f++){
    if(f>12323)gb.begin_frame(openingButtons(f));
    let pc;
    while((pc=gb.step())>=0){
      if(pc===0xff80&&f===12864){
        const model=r.slice();
        model.fill(0xee,0,16);
        assert.ok(drawLeaderSprites(model,files.get('banks/01.bin')));
        const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+16);
        assert.deepEqual(model.slice(0,16),oam);
        for(let i=2;i<16;i+=4){
          const p=oam[i]*16;
          assert.ok(p<256);
          assert.deepEqual(v.slice(p,p+16),openingTiles.slice(p,p+16));
        }
        firstDma=true;
      }
    }
  }
  assert.ok(firstDma);
  for(let order=0;order<256;order++){
    if(new Set([0,2,4,6].map(b=>(order>>b)&3)).size!==4)continue;
    for(let mask=0;mask<16;mask++){
      memory.set(seed);
      r[0x2a0]=order;
      for(let i=0;i<5;i++){
        r[0x204+32*i]=i;
        r[0x206+32*i]=(mask>>i&1)*16;
      }
      compare();
    }
  }
  for(let id=0;id<256;id++){
    memory.set(seed);
    r[0x2a0]=0xe4;r[0x206]=0;r[0x204]=id;
    compare();
  }
  assert.equal(parties.length,641);
  assert.equal(seen.size,49);
  assert.deepEqual(nativeLeaderTiles(t,files,parties),Buffer.concat(expected));
});

test('Rev 0: leader image and two walking poses in four directions, including a blocked turn',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const image=readFileSync(rom);
  const {files}=await importProject(new Blob([image]));
  const bank=files.get('banks/01.bin');
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(image,gb.image());
  assert.ok(gb.boot());
  for(let f=1;f<=13057;f++)assert.ok(gb.frame(f>=12906&&f<13025?128:openingButtons(f)));
  const checkpoint=memory.slice(),lcd=lcdComparison(t);
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const vram=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+160);
  const tiles=new Uint8Array(256),requests=[],expected=[];
  assert.deepEqual(loadLeaderTiles(r,files,tiles),{slot:0,id:0xf0,image:0});
  for(const start of [13058,13066])for(const [direction,key] of [128,64,32,16].entries()){
    memory.set(checkpoint);
    const blocked=start===13066&&direction===3;
    let previousCounter=r[0x4ff];
    for(let f=13058;f<=13096;f++){
      const input=r.slice(),counter=input[0x4ff];
      input[0x4ff]=previousCounter;
      previousCounter=counter;
      const ptr=gb.frame(openingButtons(f,start,key));
      assert.ok(ptr);
      assert.equal(r[0x436],f<start+2?0:direction);
      assert.equal(r[0x43d],!blocked&&f>=start+2&&f<start+18?direction+1:0);
      assert.equal(r[0x4ff],(counter+1)&255);
      if(blocked&&f===start+2){
        assert.equal(r[0x1720]&128,128);
        assert.deepEqual([...r.slice(0x600,0x603)],[33,248,28]);
      }
      if(f<start+3)continue;
      const page=((f-13061)&16)?0:1;
      assert.equal(page,(counter>>4)&1);
      assert.equal(gb.dma_page(),0xc0+page);
      const xy=direction<2?[72+page,64]:[72,65-page];
      assert.deepEqual([oam[1]-8,oam[0]-16],xy);
      assert.deepEqual(vram.subarray(0,256),tiles);
      for(const i of [0,256])input.fill(0xee,i,i+16);
      const model=input.slice();
      assert.ok(drawLeaderSprites(model,bank));
      const offset=page*256;
      assert.deepEqual(model.subarray(offset,offset+16),oam.subarray(0,16),'frame '+f);
      // Native buffer preparation increments C4FF. DMA displays the already prepared page.
      requests.push(Uint8Array.of(2,0,0,0,0),input);
      expected.push(Buffer.from([0xc0+page,counter,...oam.slice(0,16),...input.slice(offset+16,offset+160)]));
      lcd.check({vram,oam,scx:regs[3],scy:regs[2],wy:regs[0]&32?regs[10]:144,
        signedTiles:true,bgp:regs[7],obp0:regs[8],obp1:regs[9]},memory.subarray(ptr,ptr+160*144),[start,key,f]);
    }
  }
  assert.deepEqual(nativePages(t,bank,requests),Buffer.concat(expected));
  lcd.finish(256);
});
