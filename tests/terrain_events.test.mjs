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

test('Rev 0 event 00:19 redraws 4807 three times without a second transfer',
  {skip:!existsSync(rom)||!existsSync(wasm)},async ()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const origin=project.files.get('maps/4BD4.json');
  const field=project.files.get('maps/4807.json');
  const {entry}=exits(origin,drawTiles(origin.terrain,[0,8])).find(p=>p.x===36&&p.y===26);
  assert.deepEqual([entry.type,entry.arg],[0,0x19]);
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const bg=memory.subarray(gb.video_ram()+0x1800,gb.video_ram()+0x1c00);
  for(let f=1;f<=12862;f++)assert.ok(gb.frame(openingButtons(f)));
  const seed=memory.slice();
  for(const count of [6,7]){
    memory.set(seed);
    ram[0x2f6]=8;
    ram[0x2d9]=count;
    const requests=[[0x3e,5],[entry.arg,entry.type]];
    const transfers=[],writes=[],passes=[],indices=[],changes=[];
    let state=8,terrain,expected,previous;
    for(let f=0;f<=266;f++){
      gb.begin_frame(0);
      let pc;
      while((pc=gb.step())>=0){
        // Inject only the entry and the event, leaving its transfer and redraws to the ROM.
        if(pc===0x391d&&requests.length)ram.set(requests.shift(),0x442);
        const command=ram[0x443]*256+ram[0x442];
        if(pc===0x1bf0)transfers.push([f,command]);
        if(state!==ram[0x2f6]){
          state=ram[0x2f6];
          writes.push([f,pc,state]);
          assert.deepEqual(bg,previous);
        }
        if(ram[0x2a5]+ram[0x2a6]*256!==0x4807)continue;
        if(pc===0x2232)passes.push([state,command,f]);
        if(pc===0x2647){
          passes.at(-1).push(f);
          const next=drawTiles(field.terrain,[0,state]);
          assert.deepEqual(ram.subarray(4096),next);
          if(terrain)changes.push(next.filter((v,i)=>v!==terrain[i]).length);
          terrain=next;
        }
        if(pc===0x20db){
          passes.at(-1).push(f);
          assert.deepEqual([ram[0x42c],ram[0x42d],ram[0x43c]],[27,6,0]);
          const cells=terrain.slice();
          for(const link of exits(field,terrain))cells[link.y*64+link.x]=64|link.layer|link.index;
          cells[10*64+32]|=0x80; // Occupied by the player throughout the redraws.
          assert.deepEqual(ram.subarray(4096),cells);
          indices.push(cells[16*64+15]&31);
          expected=bg.slice();
          placeBackground(expected,terrain,{x:27,y:6});
        }
        if(pc===0x2103){
          passes.at(-1).push(f);
          assert.deepEqual(bg,expected);
          previous=bg.slice();
        }
      }
    }
    assert.equal(requests.length,0);
    if(count===6){
      assert.deepEqual(transfers,[[0,0x53e]]);
      assert.deepEqual([writes,passes],[[],[]]);
      continue;
    }
    assert.deepEqual(transfers,[[0,0x53e],[73,0x53f]]);
    assert.deepEqual(writes,[[180,0x65d,9],[209,0x65d,10],[238,0x65d,11]]);
    assert.deepEqual(passes,[
      [8,0x53f,96,109,118,127],[9,0xf00d,181,194,199,208],
      [10,0xf00d,210,223,228,237],[11,0xf00d,239,252,257,266]
    ]);
    assert.deepEqual(indices,[3,1,1,3]);
    assert.deepEqual(changes,[5,3,15]);
  }
});
