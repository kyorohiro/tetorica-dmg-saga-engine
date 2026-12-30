import assert from 'node:assert/strict';

export function route40({ram,call,events,inventory,initialCounts,afterArrival=false}){
  const state=ram[0xc2f9]>>4;
  const counts=initialCounts?.slice() ?? [4,4,5,4,4,4,5,4,0,0,1,0,0,1];
  assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const y=()=>(ram[0xc42d]+4)&255;
  const at=(id,x,row)=>assert.deepEqual([map(),ram[0xc42c]+5,y()],[id,x,row]);
  function walk(path){
    for(const part of path.match(/[UDLR]\d+/g)){
      for(let n=0;n<Number(part.slice(1));n++){
        ram[0xff89]={U:64,D:128,L:32,R:16}[part[0]];
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        call(0x1a43);
      }
    }
  }
  if(!afterArrival){
    ram.set([0x4e,5],0xc442);
    call(0x391d);
  }

  function talk(id,after,relic){
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    assert.equal(events.at(-1),id);
    assert.equal(ram[0xc2f9]>>4,after);
    if(relic!=null) counts[relic]++;
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  }
  at(0x54a2,10,10);
  walk('L1D5R3D1R2U2');
  if(state===4){
    at(0x54a2,14,14);
    assert.equal(ram[0xc600]&128,128);
    walk('U2');
  }else{
    at(0x54a2,14,15);
    talk(0x194,4,0);
    walk('U3');
  }
  at(0x547f,14,14);
  talk(0x193,5);
  walk('U5');
  at(0x547f,14,10);
  talk(0x192,6,1);
  walk('U2');
  at(0x5463,10,5);
  walk('U2L3D1L2U2');
  at(0x5463,5,3);
  talk(0x191,7,3);
  walk('U2');
  at(0x5458,26,28);
  walk('L1D6R6D1R1D4');
  at(0x5444,38,21);
  walk('L2U1L3U7L4U4L1U1');
  at(0x5444,28,9);
  talk(0x190,8,4);
  walk('U1');
  at(0x5321,32,61);
  walk('U59');
  at(0x5321,32,2);
  walk('D2R6U1R1U1R1U1');
  at(0x61fe,32,20);
  return counts;
}
