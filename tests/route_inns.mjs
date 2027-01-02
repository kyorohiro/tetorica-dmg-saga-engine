import assert from 'node:assert/strict';
import {bootSP,seedMenuStack,seedDialogueStack} from './sm83_stack.mjs';

// Branch from the recruited party. Give the first member a travel item,
// then follow the menu, transfer and field inputs through the inn dispatch.
export function visitInns(createCpu,rom,party){
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,
    0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2,0x5eb1,0xa4,0x18,0x1a9,0x1ad,0x191b,0x2d00,
    0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x28a1]);
  // Menu index, directions and counts, transfer IDs, map, player x/y, final direction.
  const routes=[
    [0,'L1U9L23U1L1U1L13U1L1U1L1U5L1U4R1U13R1U2L2U2R1',[0x58d,0x521],0x4940,42,11,16],
    [9,'U2R1U1R4U8R2U3R3',[0x5f8,0x6f7],0x56cb,14,49,16],
    [9,'D1L6D22L10U1L1U1L1U11R1U8R6U4R3U2L1',[0x5fe,0x600,0x602],0x576d,19,19,32],
    [11,'U10L4U3',[0x671,0x693],0x5d90,6,31,64]
  ];
  for(const [cursor,path,expected,inn,x,y,facing] of routes) for(const item of [0x77,0xf3]){
    const r=new Uint8Array(65536),keys=[...Array(cursor).fill(16),1],transfers=[];
    const entry=Error('inn');
    let selected;
    const call=createCpu(a=>{
      const bank=r[0x2100];
      if(a===0x3844 || a===0x3887) return 0;
      if(skip.has(a) || a===0xe75 || a===0x14ee) return 0xc9;
      if(a===0x1a7) return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(a===0x5caa && bank===1) selected=[r[0xc7ca],r[0xff8c]];
      if(a===0x1ad9) transfers.push(r[0xc443]*256+r[0xc442]);
      if(bank===1 && a===0x628a) throw entry;
      return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
    },(a,v)=>{assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));r[a]=v;},bootSP,0,0);
    r.set(party.subarray(0xc200,0xc380),0xc200);
    r[0xff88]=r[0x2100]=1;
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    seedDialogueStack(r);
    r.set([0xcb,0,0xc9],0xc0e9);
    r.set([0x3e,0,0xc3],0xc0e4);
    r[0xc207]=100;
    r[0xc20f]=r[0xcff0]=item;
    r[0xc210]=rom[0x33e80+item];
    seedMenuStack(r,call);
    call(0x5bc6);
    assert.deepEqual(selected,[15,cursor]);
    assert.equal(keys.length,0);
    assert.equal(r[0xc210],rom[0x33e80+item]-1);
    r[0xff44]=0x90;
    r[0xff88]=r[0x2100]=7;
    function move(key){
      r[0xff89]=key;
      call(0x1a43);
      r[0xff89]=0;
      for(let n=0;n<16 && r[0xc43d];n++) call(0x1a43);
      call(0x1a43);
    }
    for(const [,k,n] of path.matchAll(/([UDLR])(\d+)/g)){
      for(let i=0;i<Number(n);i++) move({U:64,D:128,L:32,R:16}[k]);
    }
    assert.deepEqual(transfers,expected);
    assert.deepEqual([r[0xc2a5]+256*r[0xc2a6],r[0xc42c]+5,r[0xc42d]+4],[inn,x,y]);
    assert.throws(()=>{move(facing);move(1);},e=>e===entry);
    assert.deepEqual([r[0xc443],r[0xc442],r[0xc2f6]>>4,r[0xc284]],[4,255,11,0xeb]);
  }
}
