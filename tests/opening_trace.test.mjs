import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons,fieldSnapshot,talkFrame} from '../docs/reference/opening.mjs';

const rom='w/roms/SaGa2.gb', modulePath='w/build/opening_trace.wasm';
const localTrace={
  skip:!existsSync(rom)||!existsSync(modulePath)?'Requires local ROM and sh tools/build_reference.sh --trace':false
};
test('Rev 0 opening: dialogue selection precedes NPC occupancy transfer',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:31,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  for(const start of [12879,12880]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    for(let f=1;f<12879;f++)assert.ok(gb.frame(openingButtons(f,start)));
    // FF89, event number/type, slot 0 Y offset, occupancy at (31,20) and (31,21).
    const sample=()=>[gb.input_flags(),r[0x442],r[0x443],r[0x603],r[0x151f]>>7,r[0x155f]>>7];
    let previous=sample();
    assert.deepEqual(previous,[0,255,255,0,1,0]);
    const writes=[],branches=[];
    for(let f=12879;f<=12882;f++){
      gb.begin_frame(openingButtons(f,start));
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        const current=sample();
        current.forEach((value,index)=>{
          if(value!==previous[index])writes.push([f,pc,index,value]);
        });
        if(f===start+2 && [0x3039,0x3071,0x3074,0x3183,0x314d].includes(pc))branches.push(pc);
        previous=current;
      }
    }
    const early=start===12879;
    assert.deepEqual(branches,early?[0x3039,0x3071,0x3074,0x3183]:[0x3039,0x3071,0x314d]);
    assert.deepEqual(writes,[
      [start+1,0x1761,0,1],
      ...(early?[[12881,0x30d2,1,8],[12881,0x30d6,2,1]]:[]),
      [12881,0x34f9,3,1],[12881,0x354b,4,0],[12881,0x355d,5,1],
      ...(early?[]:[[12882,0x34d8,3,2]])
    ]);
  }
});

test('Rev 0 opening: dialogue follows the incoming NPC before its base X changes',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  for(let start=12907;start<=12924;start++){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const occupied=()=>[r[0x1560]>>7,r[0x155f]>>7];
    const selected=start>=12908;
    const path=[];
    for(let f=1;f<=talkFrame;f++){
      const input=openingButtons(f,start);
      if(f<12909||f>start+2){
        assert.ok(gb.frame(input));
        continue;
      }
      gb.begin_frame(input);
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(f!==start+2)continue;
        if([0x3039,0x3071,0x314d,0x3183,0x30d2,0x30d6].includes(pc))path.push(pc);
        if(pc===0x3071){
          const {x,y,slots,offsets}=fieldSnapshot(gb);
          assert.deepEqual([x,y],[31,20]);
          assert.deepEqual(occupied(),selected?[0,1]:[1,0]);
          assert.deepEqual([slots[0].x,slots[0].y,offsets[0].dx,offsets[0].dy],
            f===12926?[31,21,0,0]:[32,21,12909-f,0]);
        }
      }
      assert.deepEqual(occupied(),[0,1]);
      assert.deepEqual([r[0x443],r[0x442]],selected&&f===start+2?[1,8]:[255,255]);
    }
    assert.deepEqual(path,selected?[0x3039,0x3071,0x3183,0x30d2,0x30d6]:[0x3039,0x3071,0x314d]);
    const state=fieldSnapshot(gb);
    assert.deepEqual([state.type,state.event],selected?[1,8]:[255,255]);
  }
});
