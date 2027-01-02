import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {animateTerrainRow,loadTerrainTiles,placeBackground} from '../docs/reference/field.mjs';
import {drawTiles} from '../docs/viewer/terrain.mjs';
import {exits} from '../docs/viewer/maps.mjs';
import {lcdComparison} from './lcd-helper.mjs';

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0 conditional maps preserve terrain behind event numbers on both layers',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const lcd=lcdComparison(t);
  function until(target){
    for(let i=0;i<1500000;i++){
      const pc=gb.step();
      if(pc===target)return;
      if(pc<0)gb.begin_frame(0);
    }
    assert.fail('Unreached PC '+target.toString(16));
  }
  let load,display;
  for(let f=1;f<=12862;f++){
    if(f===12802){
      gb.begin_frame(openingButtons(f));
      until(0x1b0a);
      load=memory.slice();
      assert.ok(gb.frame(0));
    }else assert.ok(gb.frame(openingButtons(f)));
    if(f===12857)display=memory.slice();
  }
  const moving=memory.slice();
  let maps=0,runs=0,frames=0,tagged=0,changes=0;
  function compareDisplay(actual,vram,mode,label){
    // Present the ROM's own background on a stable LCD frame, then on
    // a row update. Disable objects and the window for background parity.
    for(const seed of [display,moving]){
      memory.set(seed);
      ram[0x456]=mode;
      const predicted=vram.slice();
      if(seed===moving)animateTerrainRow(predicted,ram[0x439],mode);
      video.set(actual,0x1000);
      regs[0]&=~0x22;
      const ptr=gb.frame(0);
      assert.ok(ptr);
      assert.equal(regs[7],0xd2);
      assert.deepEqual(video.subarray(0x1000,0x1c00),predicted.subarray(0x1000,0x1c00),label);
      lcd.check({vram:predicted,oam:new Uint8Array(160),scx:8,scy:0,wy:144,signedTiles:true,
        bgp:0xd2,obp0:0,obp1:0},memory.subarray(ptr,ptr+160*144),label+(seed===moving?' animated':' still'));
      frames++;
    }
  }

  for(const name of project.ids){
    const map=project.files.get('maps/'+name+'.json');
    const conditions=map.terrain.ops.filter(o=>o.op===10);
    if(!conditions.length)continue;
    maps++;
    for(const {id,min} of conditions){
      const state=new Uint8Array(32);
      state[id]=min-1;
      const a=drawTiles(map.terrain,state);
      state[id]=min;
      const b=drawTiles(map.terrain,state);
      // With SCX=8 the two outside columns are only half visible.
      // Cover each changed cell with one of the nine full columns.
      const views=[];
      for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
        changes++;
        const col=i%64,row=i>>6;
        if(!views.some(({x,y})=>col>x&&col<=x+9&&row>=y&&row<y+9))
          views.push({x:col-1,y:row});
      }
      assert.ok(views.length,name);
      for(const [value,terrain] of [[min-1,a],[min,b]]){
        runs++;
        const label=name+' state '+id+'='+value;
        memory.set(load);
        ram.set([map.terrain.offset,map.terrain.offset>>8,map.terrain.set,map.tileCount,0],0x44e);
        ram.fill(0,0x2f6,0x306);
        ram[0x2f6+(id>>1)]=value<<(id%2?0:4);
        until(0x1b15);
        const cells=terrain.slice();
        for(const link of exits(map,terrain)){
          const i=link.y*64+link.x;
          assert.equal(ram[0x500+link.index],terrain[i],label);
          cells[i]=64|link.layer|link.index;
          tagged++;
        }
        assert.deepEqual(ram.subarray(4096),cells,label);
        const vram=new Uint8Array(8192);
        assert.ok(loadTerrainTiles(project.files,name,vram));
        assert.deepEqual(video.subarray(0x1000,0x1800),vram.subarray(0x1000,0x1800),label);
        until(0x20d7);
        const view=memory.slice();
        for(const {x,y} of views)for(const layer of [0,32]){
          memory.set(view);
          ram[0x42c]=x;ram[0x42d]=y;ram[0x43c]=layer;
          video.fill(0,0x1800,0x1c00);
          until(0x2103);
          const bg=vram.subarray(0x1800,0x1c00);
          placeBackground(bg,terrain,{x,y,layer});
          assert.deepEqual(video.subarray(0x1800,0x1c00),bg,label+' layer '+layer);
          const actual=video.slice(0x1000,0x1c00);
          compareDisplay(actual,vram,map.terrainAnimation,label+' '+x+','+y+' layer '+layer);
        }
      }
    }
  }
  assert.deepEqual({maps,runs,frames,tagged,changes},{maps:30,runs:80,frames:1128,tagged:458,changes:1215});
  lcd.finish(frames);
});
