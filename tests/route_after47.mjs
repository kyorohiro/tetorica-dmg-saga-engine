import assert from 'node:assert/strict';
import {route40} from './route_40.mjs';
import {route42} from './route_42.mjs';

export function songMenu(ram){
  let keys=null;
  return {
    get active(){return keys!==null;},
    select(inputs,walk){
      keys=inputs;
      walk('A');
      assert.deepEqual(keys,[]);
      keys=null;
    },
    read(a){
      if(keys){
        // 二択と曲選択の入力だけをポーリングごとに供給する。
        if(a===0x68f)ram[0xff89]=0;
        if([0xa4,0x10,0x18,0x1a9,0x1ad].includes(a)) return 0xc9;
        if(a===0x1a7)return 0x3e;
        if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      }
    }
  };
}

export function after47({ram,call,events,battles,transfers,arrivals,at,walk,inventory,initialCounts,bag,prior,menu,onPass}){
  const n=initialCounts.reduce((a,b)=>a+b);
  events.length=battles.length=transfers.length=0;
  walk('LUUUUUULUULLLLLLLLLLDLLLLL');
  at(0x5321,32,2);
  for(let j=0;j<1200 && ram[0xc2a5]+256*ram[0xc2a6]===0x5321;j++){
    const y=(ram[0xc42d]+4)&255;
    ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
    call(0x1a43);
  }
  at(0x52fb,28,9);
  walk('DDDDDDDDDDDDRRRRRRRRRRU');
  at(0x5366,32,37);
  walk('UULULLLLLU');
  at(0x5366,26,34);
  if(prior===4){
    const saved=ram.slice(), cpuState=call.save(), length=events.length;
    for(let index=0;index<=17;index++){
      if(index===7)continue;
      arrivals.length=0;
      menu.select(index===17?[1,2]:[1,...Array(index).fill(16),1],walk);
      at(0x5366,26,34);
      assert.equal(ram[0xc2f9]>>4,0);
      assert.deepEqual(arrivals,[]);
      ram.set(saved);
      call.restore(cpuState);
      events.length=length;
    }
  }
  arrivals.length=0;
  menu.select([1,...Array(7).fill(16),1],walk);
  assert.deepEqual(arrivals,[0x6cd]);
  at(0x53ac,29,4);
  assert.equal(ram[0xc2f9]>>4,1);
  walk('DDDDDLDA');
  assert.equal(ram[0xc2f9]>>4,2);
  walk('DDDDD');
  at(0x53ac,14,10);
  walk('LLLLLLLLLUUUUUURRURRRDDD'+'DDDDDDD'+'DDLLLULLUUUUURUUUA'+'DDDDDRDD');
  at(0x54a2,10,10);
  assert.deepEqual(arrivals,[0x6cd,0x54c,0x5d0,0x5d4,0x5d6,0x550,0x573,0x54e]);
  assert.deepEqual(events,[4,4,0x32,0x96,0x57,8,0x29,0x186]);
  assert.deepEqual(transfers,[0x5e8,0x5ca,0x54c,0x5d0,0x5d4,0x5d6,0x54e]);
  const counts=route40({ram,call,events,inventory,initialCounts,afterArrival:true});
  assert.equal(ram[0xc2d9],n+4);
  const saved=ram.slice(), cpuState=call.save();
  for(const collect of prior?[true,false]:[false]){
    if(prior && !collect){ram.set(saved);call.restore(cpuState);}
    events.length=battles.length=transfers.length=0;
    route42({ram,call,events,inventory,initialCounts:counts,bag,battles,transfers,after40:true,collect});
    assert.equal(ram[0xc2d9],n+6+Number(collect));
    if(collect)onPass?.();
  }
}
