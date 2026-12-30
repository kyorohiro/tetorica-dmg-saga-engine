import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {baseline,inventory,evaluate,applyStep,flagCount} from '../docs/viewer/maps.mjs';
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
