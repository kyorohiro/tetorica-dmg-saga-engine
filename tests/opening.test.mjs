import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons,endFrame,fieldSnapshot} from '../docs/reference/opening.mjs';

const path='w/roms/SaGa2.gb';
test('Rev 0 opening: first step and NPC occupancy from assembled Files',{skip:!existsSync(path)},async()=>{
  const project=await importProject(new Blob([readFileSync(path)]));
  const gb=(await WebAssembly.instantiate(readFileSync('docs/reference/player.wasm'))).instance.exports;
  gb._initialize();
  const rows=project.files.get('npc/4833.json');
  assert.equal(rows[0].x,33);
  assert.equal(rows[0].pc,0x484c);
  for(const [down,x] of [[false,33],[true,33],[true,34]]){
    rows[0].x=x;
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const occupied=(x,y)=>Boolean(ram[4096+y*64+x]&128);
    const maps=[];
    let prev=0;
    for(let frame=1;frame<=endFrame;frame++){
      assert.ok(gb.frame(!down&&frame>12840?0:openingButtons(frame)));
      const map=ram[0x2a5]+256*ram[0x2a6];
      if(map!==prev)maps.push([frame,map]);
      prev=map;
      if(frame===12825)assert.equal(ram[0x600],21);
      if(frame===12826||frame===endFrame){
        const slots=fieldSnapshot(gb).slots;
        assert.deepEqual(slots,rows.slice(0,4).map(({x,y,type,event},slot)=>({slot,x,y,type,event})));
      }
      if(frame>=12840){
        const state=fieldSnapshot(gb);
        const moved=down&&frame>=12863;
        assert.deepEqual([state.x,state.y,state.moving],[31,moved?20:19,moved&&frame<12879?1:0]);
        if(frame===12840)assert.deepEqual([occupied(33,27),occupied(34,27)],[x===33,x===34]);
      }
    }
    assert.deepEqual(maps,[[1745,0x4800],[1912,0x486b],[6956,0x489d],[12781,0x4833]]);
    assert.deepEqual([occupied(31,19),occupied(31,20)],[!down,down]);
  }
});
