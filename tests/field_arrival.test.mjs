import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {northExitFrame,openingField,fieldTransfer,initialField,arrivalSprites,placeBackground,
  loadTerrainTiles,loadLeaderTiles,loadNpcTiles,loadSharedTiles} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeNorthExit,nativeOpening,nativePages} from './talk-helper.mjs';
import {lcdComparison} from './lcd-helper.mjs';

test('North exit fade and DMA timing across counter wrap',t=>{
  const counters=[0,15,16,251,255],expected=[];
  for(const counter of counters){
    for(const [route,last] of [['out',76],['back',75],['reuse',51]])for(let i=0;i<=last;i++){
      const {palette,page,dma,destination,npcs}=northExitFrame(i,counter,route);
      expected.push(palette,page,+dma,+destination,+npcs);
    }
  }
  assert.deepEqual(nativeNorthExit(t,counters),Buffer.from(expected));
  assert.deepEqual([0,7,14,54,55,62,69].map(f=>northExitFrame(f,0).palette),
    [0x92,0x51,0,0,0x51,0x92,0xd2]);
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: north exit arrival with original and alternate NPC placement',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project,bank=files.get('banks/01.bin');
  const result=fieldTransfer(files,'4833',openingField(files),{x:31,y:18,direction:1});
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const mem=new Uint8Array(gb.memory.buffer);
  mem.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=mem.subarray(gb.work_ram(),gb.work_ram()+8192);
  const v=mem.subarray(gb.video_ram(),gb.video_ram()+8192);
  const regs=mem.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const lcd=lcdComparison(t);
  for(let f=1;f<12879;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):f<12878?64:0));
  const ptr=gb.frame(0); // The step interface updates this same framebuffer.
  assert.ok(ptr);
  const seed=mem.slice(),counter=r[0x4ff];
  const previous=new Uint8Array(8192);
  assert.ok(loadLeaderTiles(r,files,previous));
  assert.ok(loadTerrainTiles(files,'4833',previous));
  const bg=previous.subarray(0x1800,0x1c00),{terrain}=openingField(files);
  placeBackground(bg,terrain,{x:26,y:15});
  placeBackground(bg,terrain,{x:26,y:14,offset:960,strip:'row'});
  assert.equal(r[0x2fd],3);
  for(const value of [3,2]){
    mem.set(seed);
    r[0x2fd]=value;
    const state=new Uint8Array(32);
    state[15]=value;
    const field=initialField(files,result.id,result.player,state,[]);
    assert.equal(field.actors.length,value===3?1:7);
    const vram=new Uint8Array(8192);
    assert.ok(loadLeaderTiles(r,files,vram));
    assert.ok(loadSharedTiles(files,vram));
    assert.ok(loadNpcTiles(files,result.id,vram));
    assert.ok(loadTerrainTiles(files,result.id,vram));
    placeBackground(vram.subarray(0x1800,0x1c00),field.terrain,result.camera);
    const model=arrivalSprites(field,bank,{kind:2,base:0x4100});
    const native=nativeOpening(t,field,0);
    native.set(model.subarray(0x42c,0x437),0x42c);
    native[0x4ff]=15;
    const oam=model.slice(256,416);
    assert.deepEqual(nativePages(t,bank,[Buffer.of(3,0,0,0,0),native]),Buffer.from([193,16,...oam]));
    for(let i=0;i<=76;i++){
      const {palette,page,dma,destination,npcs}=northExitFrame(i,counter);
      gb.begin_frame(0);
      let pc,transfers=0;
      while((pc=gb.step())>=0)if(pc===0xff80)transfers++;
      assert.equal(transfers,+dma,'DMA at frame '+(12880+i));
      const sprites=model.slice((page-192)*256,(page-192)*256+160);
      if(!npcs)sprites.fill(0,16);
      assert.equal(gb.dma_page(),page);
      assert.deepEqual(sprites,mem.slice(gb.sprite_ram(),gb.sprite_ram()+160));
      const scx=8,scy=destination?0:240;
      assert.deepEqual([regs[2],regs[3],regs[7],regs[8],regs[9]],[scy,scx,palette,palette,palette]);
      lcd.check({vram:destination?vram:previous,oam:sprites,scx,scy,wy:144,signedTiles:true,
        bgp:palette,obp0:palette,obp1:palette},mem.slice(ptr,ptr+160*144),12880+i);
    }
    assert.deepEqual(model.slice(4096),r.slice(4096));
    for(let p=0x600;p<0x700;p+=16){
      const end=p+(model[p]&128?1:16);
      assert.deepEqual(model.slice(p,end),r.slice(p,end));
    }
    assert.deepEqual(vram.slice(0,0x800),v.slice(0,0x800));
  }
  lcd.finish(154);
});
