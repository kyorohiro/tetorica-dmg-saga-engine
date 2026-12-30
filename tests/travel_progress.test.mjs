import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {baseline,inventory,evaluate,applyStep,flagCount,transfers,exits} from '../docs/viewer/maps.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

const file='w/roms/SaGa2.gb';
const local={skip:!existsSync(file)};
function fixture(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  return {rom,maps};
}

test('Local state 18 assignments from terrain and active NPC slots',local,()=>{
  const {rom,maps}=fixture();
  // Map, type, event, write bank, PC, assigned value. Use null for increment.
  const sites=[
    [0x4c1d,0,0x43,10,0x4359,2],
    [0x4d92,1,0x4a,10,0x4c59,4],
    [0x4e63,1,0x53,10,0x500d,5],
    [0x524a,1,0xec,10,0x7994,7],
    [0x5366,0,8,11,0x477f,8],
    [0x55ba,0,0x2a,10,0x5f53,9],
    ...[0xc2,0xc3,0xc4,0xc5].map(id=>[0x59e8,1,id,11,0x54ed,10]),
    [0x5e72,0,0x75,11,0x5982,11],
    [0x63b1,0,0x5e,11,0x56c4,12],
    [0x5fc9,0,0x84,11,0x6020,13],
    [0x5ff9,0,0x55,11,0x5606,14],
    [0x6233,0,0x8e,11,0x6539,null]
  ];
  for(const [address,type,event,bank,pc,value] of sites){
    const map=maps.find(m=>m.address===address);
    const match=row=>row.type===type && (row.event??row.arg)===event;
    const npc=map.rows.find(match);
    const state=new Uint8Array(32);
    if(npc?.condition) state[npc.condition.id]=npc.condition.min;
    if(event===0x43) state[1]=11;
    assert.ok(npc?evaluate(map.rows,state,[]).some(r=>r.slot&&match(r)):map.entries.some(match));
    const answers=event===8?[0,7,9]:[0,0];
    const {steps}=dialogue(rom,scriptEntry(rom,type,event),state,answers);
    assert.deepEqual(steps.filter(s=>s.id===24 && s.after!=null)
      .map(s=>[s.bank,s.pc,s.op,s.after]),[[bank,pc,value===null?0x12:0x14,value??1]]);
  }
});

import {commands,drawTiles} from '../docs/viewer/terrain.mjs';

test('Late travel unlock depends on the value entering the battle, not recruitment',local,()=>{
  const {rom,maps}=fixture();
  const rows=maps.find(m=>m.address===0x6233).rows;
  for(let initial=0;initial<16;initial++) for(const visit of [false,true]){
    const s=new Uint8Array(32), flags=new Uint8Array(flagCount);
    s[24]=initial;
    function run(type,id,answers=[]){
      const result=dialogue(rom,scriptEntry(rom,type,id),s,answers);
      assert.equal(result.end,'finished');
      const moves=transfers(rom,result.steps,s,flags);
      for(const step of result.steps) applyStep(step,s,flags);
      return moves;
    }
    function npc(number,type,id){
      assert.ok(evaluate(rows,s,flags).some(r=>r.slot && r.number===number && r.type===type && r.event===id));
    }
    if(visit) assert.equal(run(0,0x55)[0].address,0x6174);
    assert.equal(run(0,0x5c)[0].address,0x6233);
    npc(1,0,0x8e);
    const pending=dialogue(rom,scriptEntry(rom,0,0x8e),s,[]);
    assert.equal(pending.end,'battle');
    assert.ok(!pending.steps.some(step=>step.id===24 && step.after!=null));
    run(0,0x8e,[0]);
    const limit=visit?15:Math.min(15,initial+1);
    assert.deepEqual([s[13],s[24]],[2,limit]);
    npc(4,0,0x8f);
    run(0,0x8f);
    assert.deepEqual([s[13],s[24]],[3,limit]);
    npc(8,1,0xe6);
    run(1,0xe6);
    assert.deepEqual([s[0],s[13],s[24]],[11,4,limit]);
    // Inspect each unlocked destination independently from the same post-join state.
    for(const [i,id,target] of [[14,0x55,0x6174],[15,0x5c,0x6233]]){
      if(i>limit) continue;
      const d=dialogue(rom,scriptEntry(rom,0,0x60+i),s,[]);
      const [move]=transfers(rom,d.steps,s,flags);
      const map=maps.find(m=>m.address===move.address);
      const tiles=drawTiles(commands(rom,map.address),move.values,rom);
      const north=exits(map,tiles).find(e=>e.x===move.x && e.y===move.y-1 && e.layer===0);
      assert.deepEqual([north.entry.type,north.entry.arg],[0,id]);
      const next=dialogue(rom,scriptEntry(rom,0,id),move.values,[]);
      const [dest]=transfers(rom,next.steps,move.values,move.bits);
      assert.equal(dest.address,target);
      assert.equal(dest.values[24],limit);
    }
  }
});

test('North end of 07:6097 leads to the 06:AE approach without updating state 18',local,()=>{
  const {rom,maps}=fixture();
  const map=maps.find(m=>m.address===0x6097);
  const state=new Uint8Array(32);
  state[12]=3;
  state[24]=13;
  const cells=drawTiles(commands(rom,map.address),state,rom);
  const {entry}=exits(map,cells).find(e=>e.x===32 && e.y===1);
  assert.deepEqual([entry.type,entry.arg],[0,0x9e]);
  const d=dialogue(rom,scriptEntry(rom,entry.type,entry.arg),state,[]);
  const [dest]=transfers(rom,d.steps,state,new Uint8Array(flagCount));
  assert.deepEqual([dest.event.type,dest.event.arg,dest.address,dest.x,dest.y],[6,0xae,0x61fe,33,38]);
  assert.deepEqual([dest.values[14],dest.values[24]],[14,13]);
});
