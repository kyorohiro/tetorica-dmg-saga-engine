import assert from 'node:assert/strict';
import {bootSP,seedMenuStack,seedDialogueStack} from './sm83_stack.mjs';

// Branch from the recruited party. Keep the pre-join items,
// then follow the menu, transfer and field inputs through the inn dispatch.
export function visitInns(createCpu,rom,party,teleportSlot=0){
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
    let battle=true,atInn=false,answer,rejected;
    let selected;
    const call=createCpu(a=>{
      const bank=r[0x2100];
      if(battle){
        if(bank===1 && a===0x6b9f){rejected=true;return 0xc9;}
        if(bank===13 && [0x4074,0x01e3,0x4217,0x4152].includes(a)) return 0xc9;
        if(a===0x28fd || (bank===12 && a===0x20)) return 0xc9;
      }
      if(bank===1 && a===0x628a){
        atInn=true;
        assert.deepEqual([r[0xc443],r[0xc442],r[0xc2f6]>>4,r[0xc284],r[0xc294]],[4,255,11,0xeb,0]);
      }
      if(atInn){
        if(a===0x1b9){r[0xff8c]=answer;return 0xc9;}
        if(a===8 || (bank===1 && [0x5e77,0x5e0d,0x5e65].includes(a))) return 0xc9;
        if(bank===1 && [0x62e6,0x62fb].includes(a)){
          assert.equal(a,answer===0?0x62e6:0x62fb);
          throw entry;
        }
      }
      if(a===0x3844 || a===0x3887) return 0;
      if(skip.has(a) || a===0xe75 || a===0x14ee) return 0xc9;
      if(a===0x1a7) return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(a===0x5caa && bank===1) selected=[r[0xc7ca],r[0xff8c]];
      if(a===0x1ad9) transfers.push(r[0xc443]*256+r[0xc442]);
      return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
    },(a,v)=>{assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));r[a]=v;},bootSP,0,0);
    r.set(party.subarray(0xc200,0xc380),0xc200);
    r[0xff88]=r[0x2100]=1;
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    seedDialogueStack(r);
    r.set([0xcb,0,0xc9],0xc0e9);
    r.set([0x3e,0,0xc3],0xc0e4);
    const bank=n=>{r[0xff88]=r[0x2100]=n;};
    r.set(party.subarray(0xc44e,0xc451),0xc44e);
    for(let i=0;i<4;i++) r.set([100,0,100,0],0xc207+i*32);
    const actor=item===0x77?0:1;
    function checkItems(used,paid=false){
      for(const [addr,id] of [[0xc20f,0x77],[0xc22f+2*teleportSlot,0xf3]]){
        const restored=paid && id===0xf3 && party[0xc225]===2;
        const spent=Number(used && id===item && !restored);
        assert.deepEqual([...r.slice(addr,addr+2)],[id,rom[0x33e80+id]-spent]);
      }
    }
    checkItems(false);
    // Stage the fifth member's third slot, then run the action and victory writeback.
    function chooseHeart(available){
      rejected=false;
      r.fill(0,0xd000,0xe000);
      r[0xff8b]=1;
      bank(13);
      call(0x405b);
      assert.equal(r[0xd41a],Number(available));
      bank(1);
      r[0xc709]=4;
      r.fill(255,0xd443,0xd447);
      r[0xff8c]=2;
      r[0xff9f]=0;
      call(0x6bac);
      assert.equal(rejected,!available);
      assert.deepEqual([...r.slice(0xd443,0xd447)],available?[0x7c,0,8,2]:[255,255,255,255]);
    }
    chooseHeart(true);
    bank(13);
    r[0xd500]=r[0xd501]=1;
    r.set([0,4,255],0xd803);
    call(0x417b);
    assert.deepEqual([r[0xd90c],r[0xd41a],r[0xc294]],[0x36,0,1]);
    r[0xd50a]=255;
    call(0x4288);
    assert.deepEqual([r[0xc293],r[0xc294]],[0x7c,0]);
    battle=false;
    bank(1);
    r[0xff8b]=0;
    r[0xc709]=actor;
    r[0xff9d]=actor?teleportSlot:0;
    r[0xc207]=90;
    r.set([10,0,0],0xc2a2);
    r[0xcff0]=item;
    checkItems(false);
    seedMenuStack(r,call);
    call(0x5bc6);
    assert.deepEqual(selected,[(party[0xc302]>>4)+1,cursor]);
    assert.equal(keys.length,0);
    checkItems(true);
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
    const before=r.slice(),regs=call.save();
    for(answer of [1,0]){
      r.set(before);
      call.restore(regs);
      atInn=false;
      assert.throws(()=>{move(facing);move(1);},e=>e===entry);
      const paid=answer===0;
      assert.deepEqual([r[0xc745],r[0xc746],r[0xc2a2],r[0xc207],r[0xc294]],
        [10,0,paid?0:10,paid?100:90,Number(paid)]);
      checkItems(true,paid);
      atInn=false;
      battle=true;
      call.restore(regs); // Discard the simulated inn call stack, keep the resulting RAM.
      chooseHeart(paid);
      battle=false;
    }
  }
}
