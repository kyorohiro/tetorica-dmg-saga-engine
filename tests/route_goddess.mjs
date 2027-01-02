import assert from 'node:assert/strict';
import {fifthMember} from '../docs/viewer/party.mjs';

export function checkFifth(rom,ram,state){
  const m=fifthMember(rom,state);
  const hp=[m.hp&255,m.hp>>8];
  assert.deepEqual([...ram.slice(0xc280,0xc29f)],[
    ...rom.subarray(0x38000+m.namePC,0x38004+m.namePC),m.id,m.type,0,
    ...hp,...hp,...m.stats,...m.slots.flatMap(s=>[s.item,s.uses])
  ],m.name);
}

// Input paths shared by the isolated entry tests and the continuous route.
export function toSouthEntrance({location,ram,call,walk}){
  function ride(direction,end){
    const start=location()[0];
    for(let n=0;n<1200 && location()[0]===start;n++){
      ram[0xff89]=location()[2]===end?0:direction;
      call(0x1a43);
    }
    ram[0xff89]=0;
    assert.notEqual(location()[0],start);
  }
  for(const leg of ['U14R16D4L1D3R2D3L2D3R2D3L1D2','D1L1D3R2D3L2D3R2D3L1D10','D1R28U8L1U1']){
    for(const [,key,n] of leg.matchAll(/([UDLR])(\d+)/g)) walk(key.repeat(Number(n)));
  }
  ride(64,1);
  walk('RRRRRRRUU');
  ride(128,63);
  walk('LLLLLLLLUU');
  assert.deepEqual(location(),[0x6010,32,41]);
}

export function throughTower({location,ram,call,walk,calls,battles,skipChest}){
  walk('D'.repeat(16)+'R');
  assert.deepEqual(location(),[0x5ff9,31,28]);
  walk('R');
  assert.deepEqual(location(),[0x60a8,11,2]);
  assert.equal(ram[0xc303]&15,1);
  // Direction inputs found by breadth-first search with CPU and RAM snapshots.
  for(const [path,map,x,y] of [
    ['DDDDLLLLDLDLDLDDDDRRURRRRRDDDDDDLLLUU',0x60bf,21,14],
    ['UUUUURRRRRRRRUUUUULLULLUU',0x60d2,11,31],
    ['UUUUUUUUURRRRRUUUUUUUURURRRRRRRRDDDDDLLDDDDDLLLLLUU',0x60dd,17,24],
    ['UUUUULULUUUUUUUUUU',0x60f0,22,28],
    ['UUUUUUUUUUUUULLLLUUUUUUUUUUUUUU',0x6103,20,9],
    ['UULLLLLLLLLULULLUUUU',0x6116,20,25],
    ['UUUUUUUUUUUUUUUUUULLLLLLLLLLLLUUUUUU',0x6129,31,18],
    ['UULLLLLLLLLLLLLLLUUUUUURRRRUUUULLLLLLLLLLLLLLLUU',0x6134,21,17],
    ['UUUUUUUU',0x6147,24,30],
    ['UUUUUUUUUUUUUUULLLLLLLLLLULULLUUUUUUUUURRRRRRRRRRRRRUUUU',0x615a,12,52]
  ]){
    walk(path);
    assert.deepEqual(location(),[map,x,y]);
    assert.deepEqual([ram[0xc2fc],ram[0xc2d9],ram[0xc302],ram[0xc2fe]>>4],[0x30,0,0xd0,0]);
  }
  calls.length=0;
  walk('U'.repeat(37));
  assert.deepEqual(location(),[0x615a,12,16]);
  ram[0xff89]=1;
  call(0x1a43);
  ram[0xff89]=0;
  assert.deepEqual(calls,[0x86]);
  assert.equal(battles.at(-1),0x81);
  assert.equal(ram[0xc2fc],0x40);
  walk('UUUU');
  assert.deepEqual(location(),[0x615a,12,13]);
  assert.equal(ram[0xc2d9],0);
  if(!skipChest){
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
  }
  assert.deepEqual([ram[0xc2d9],ram[0xc2f0]],skipChest?[0,0]:[1,1]);
  walk('RUUUUL'+'U'.repeat(9));
  assert.deepEqual(calls,[0x86,0x6c5,0x31]);
  calls.splice(0,2);
}

export function toApollo({location,ram,call,walk}){
  assert.deepEqual(location(),[0x6097,32,61]);
  walk('UUUU');
  for(let n=0;n<1100 && (location()[2]!==5 || ram[0xc43d]);n++)call(0x1a43);
  assert.deepEqual(location(),[0x6097,32,5]);
  walk('UUUU');
  assert.deepEqual(location(),[0x61fe,33,38]);
  walk('LUUUUU');
  assert.deepEqual(location(),[0x6233,32,51]);
  walk('UUUUUULUULUUUUULUULLUUUUUUUUUULUUUUUUURRUUURRUUURR');
  assert.deepEqual(location(),[0x6233,32,13]);
}
