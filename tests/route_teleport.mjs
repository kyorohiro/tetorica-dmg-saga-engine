import assert from 'node:assert/strict';
import {bootSP} from './sm83_stack.mjs';

// Run the party and enemy packers on a copy. Only the eater returns to the
// route, so simulated rewards cannot subsidize the separate shop test.
export function feedSecond(createCpu,rom,party,formation){
  const r=new Uint8Array(65536);
  const call=createCpu(a=>{
    if(a>=0x8000)return r[a];
    const bank=r[0x2100];
    if(bank===13 && [0x4074,0x2b82,0x4038,0x01dd,0x4349].includes(a))return 0xc9;
    if(bank===12 && a===0x20)return 0xc9;
    return rom[a<0x4000?a:(bank-1)*0x4000+a];
  },(a,v)=>{assert.ok(a>=0xc000||a===0x2100);r[a]=v;},bootSP,0,0);
  r.set(rom.subarray(0xe6,0xef),0xc0e0);
  r.set(party.subarray(0xc200,0xc2a1),0xc200);
  r[0xff88]=r[0x2100]=13;
  call(0x405b);
  assert.ok([0x2a,2].includes(formation));
  const first=formation===0x2a;
  assert.deepEqual([r[0xd10a],r[0xd10b]],[first?0xf5:5,2]);
  const state=call.save();
  state.registers[1]=formation;
  call.restore(state);
  call(0x2b14);
  call(0x4010);
  const groups=[0xd500,0xd600,0xd700];
  assert.deepEqual(groups.map(a=>[r[a+10],r[a]]),first?
    [[0x7d,1],[0x46,1],[0xcd,1]]:[[0x80,1],[0xfc,1],[0xee,2]]);
  for(const a of groups)r[a+1]=0;
  r[0xff8b]=1;
  r[0xff8c]=1;
  const initial=r.slice(),regs=call.save(),counts=new Map();
  let member;
  for(let seed=0;seed<256;seed++){
    r.set(initial);
    call.restore(regs);
    r[0xc0a6]=seed;
    call(0x4292);
    const meat=r[0xd845]?r[0xcf10]:null;
    counts.set(meat,(counts.get(meat)??0)+1);
    if(meat!==(first?0x46:0x80))continue;
    assert.equal(r[0xc224],first?5:0x35);
    if(!first)assert.deepEqual([...r.slice(0xc239,0xc23b)],[0xf3,30]);
    member??=r.slice(0xc220,0xc240);
  }
  assert.deepEqual(counts,new Map(first?[[null,142],[0x46,48],[0x7d,66]]:[[null,141],[0xee,49],[0x80,66]]));
  party.set(member,0xc220);
}
