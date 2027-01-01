import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {openingField,fieldTransfer,initialField,arrivalSprites,placeBackground,
  loadTerrainTiles,loadLeaderTiles,loadNpcTiles,loadSharedTiles} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeOpening,nativePages} from './talk-helper.mjs';
import {lcdComparison} from './lcd-helper.mjs';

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
  for(let f=1;f<=12879;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):f<12878?64:0));
  const seed=mem.slice();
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
    for(let f=12880;f<12955;f++)assert.ok(gb.frame(0));
    const first=gb.frame(0);
    assert.deepEqual(model.slice(4096),r.slice(4096));
    for(let p=0x600;p<0x700;p+=16){
      const end=p+(model[p]&128?1:16);
      assert.deepEqual(model.slice(p,end),r.slice(p,end));
    }
    assert.deepEqual(vram.slice(0,0x800),v.slice(0,0x800));
    const {scx,scy}=result.camera;
    const leaderOnly=oam.slice();
    leaderOnly.fill(0,16);
    for(const [frame,sprites] of [[12955,leaderOnly],[12956,oam]]){
      const ptr=frame===12955?first:gb.frame(0);
      assert.equal(gb.dma_page(),193);
      assert.deepEqual(sprites,mem.slice(gb.sprite_ram(),gb.sprite_ram()+160));
      lcd.check({vram,oam:sprites,scx,scy,wy:144,signedTiles:true,bgp:regs[7],obp0:regs[8],obp1:regs[9]},
        mem.slice(ptr,ptr+160*144),frame);
    }
  }
  lcd.finish(4);
});
