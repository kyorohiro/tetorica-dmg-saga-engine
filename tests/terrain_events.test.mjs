import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingWindow} from '../docs/reference/talk.mjs';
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

async function prepareEvent19(){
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
  return {gb,memory,ram,bg,field,entry};
}

test('Rev 0 event 00:19 redraws 4807 three times without a second transfer',
  {skip:!existsSync(rom)||!existsSync(wasm)},async ()=>{
  const {gb,memory,ram,bg,field,entry}=await prepareEvent19();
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

test('Rev 0 event 00:19 checks the ground before accepting movement after dialogue',
  {skip:!existsSync(rom)||!existsSync(wasm)},async ()=>{
  const {gb,memory,ram,entry,field}=await prepareEvent19();
  ram[0x2f6]=8;
  ram[0x2d9]=7;
  assert.equal(ram[0xa9],249);
  const seed=memory.slice();
  const watched=new Set([0x1a43,0x27d2,0x3039,0x26d5,0x2718,0x391d,0x28a1,0x2b14]);
  const position=()=>[ram[0x42c]+(ram[0x42e]>>4),ram[0x42d]+(ram[0x42f]>>4),ram[0x43d]];
  function frame(button){
    gb.begin_frame(button);
    const hits=[];
    let pc;
    while((pc=gb.step())>=0)if(watched.has(pc))hits.push(pc);
    return hits;
  }
  for(const rng of [249,1]){
    memory.set(seed);
    ram[0xa9]=rng;
    const requests=[[0x3e,5],[entry.arg,entry.type]];
    for(let f=0;f<170;f++){
      gb.begin_frame(0);
      let pc;
      while((pc=gb.step())>=0)if(pc===0x391d&&requests.length)ram.set(requests.shift(),0x442);
    }
    assert.equal(requests.length,0);
    const before=memory.slice();
    for(const button of rng===249?[16]:[0,1,16,32,64,128]){
      memory.set(before);
      for(let f=170;f<=266;f++){
        assert.deepEqual(frame(button),[]);
        assert.deepEqual(position(),[32,10,0]);
        if(f===208||f===237||f===266)assert.equal(ram[0x2f6],9+(f-208)/29);
      }
      // Advance the dialogue identically after releasing each test input.
      for(let f=267;f<1086;f++)assert.deepEqual(frame(f%30<4?1:0),[]);
      assert.deepEqual(position(),[32,10,0]);
    }
    // The preceding case ends with Down for rng=1. Check it was not queued.
    if(rng===249){
      const expected=new Uint8Array(8192);
      openingWindow(expected);
      assert.deepEqual(ram.subarray(4096,4256),expected.subarray(4096,4256));
    }
    const resume=memory.slice();
    for(const [button,x,y,moving] of [[16,33,10,4],[32,31,10,3],[64,32,9,2],[128,32,11,1],[0,32,10,0]]){
      memory.set(resume);
      assert.deepEqual(frame(button),[]);
      assert.deepEqual(frame(button),[]);
      const hits=frame(button);
      if(rng===249){
        assert.deepEqual(hits,[0x1a43,0x27d2,0x28a1,0x2b14]);
        assert.deepEqual(position(),[32,10,0]);
        checkBattleReturn({gb,memory,ram,field,position});
        break;
      }
      assert.deepEqual(hits,[0x1a43,0x27d2,0x3039,0x26d5,...(button?[0x2718]:[]),0x391d]);
      assert.deepEqual(position(),[x,y,moving]);
    }
  }
});

// Start at the end of frame 1088. No battle result, party stats or menu
// selections are injected. Branch again just before control returns.
function checkBattleReturn({gb,memory,ram,field,position}){
  const battle=memory.slice();
  const terrain=drawTiles(field.terrain,[0,11]);
  const cells=terrain.slice();
  for(const p of exits(field,terrain))cells[p.y*64+p.x]=64|p.layer|p.index;
  cells[10*64+32]|=128;
  const fixed=new Set([0x2647,0x2103,0xf10,0x27d2,0x289f,0x3039,0x26d5,0x2718]);
  const outcomes=new Set([0x4146,0x4251,0x4274,0x4288]);
  function trace(f,button,log){
    gb.begin_frame(button);
    let pc;
    while((pc=gb.step())>=0){
      if(!fixed.has(pc)&&!(outcomes.has(pc)&&gb.rom_bank()===13))continue;
      log.push([f,pc]);
      if(pc===0x2647)assert.deepEqual(ram.subarray(4096),terrain);
      if(pc===0xf10){
        assert.deepEqual(position(),[32,10,0]);
        assert.deepEqual([ram[0x2a5]+256*ram[0x2a6],ram[0x2f6]],[0x4807,11]);
        assert.deepEqual(ram.subarray(4096),cells);
      }
    }
  }
  for(const escape of [true,false]){
    memory.set(battle);
    const back=escape?1396:7969;
    const log=[];
    for(let f=1089;f<back-4;f++){
      let button=f%12<4?1:0;
      if(escape)button=f>1339?0:f%30<4?1:f%30>=15&&f%30<19?128:0;
      trace(f,button,log);
    }
    assert.deepEqual(log,escape
      ?[[1339,0x4146],[1356,0x2647],[1373,0x2103]]
      :[[7769,0x4274],[7826,0x4288],[7929,0x2647],[7946,0x2103]]);
    const restored=memory.slice();
    for(const button of [0,16]){
      memory.set(restored);
      const hits=[];
      for(let f=back-4;f<=back;f++)trace(f,button,hits);
      assert.deepEqual(hits.map(([f,pc])=>[f-back,pc]),button
        ?[[0,0xf10],[0,0x3039],[0,0x26d5],[0,0x2718]]
        :[[0,0xf10],[0,0x3039],[0,0x26d5]]);
      assert.deepEqual(position(),button?[33,10,4]:[32,10,0]);
      const checks=[];
      for(let f=back+1;f<=back+16;f++){
        const steps=[];
        trace(f,0,steps);
        for(const [,pc] of steps)if(pc===0x27d2||pc===0x289f)checks.push([f-back,pc]);
        assert.equal(ram[0xa9],button&&f===back+16?252:251);
      }
      assert.deepEqual(checks,button?[[16,0x27d2],[16,0x289f]]:[]);
      assert.deepEqual(position(),[button?33:32,10,0]);
    }
  }
}
