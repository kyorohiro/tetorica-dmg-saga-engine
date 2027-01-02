import assert from 'node:assert/strict';
import {bootSP} from './sm83_stack.mjs';

// Run each window's own text script up to the first input request or
// the first operand of a control byte expanded from the second member's name.
export function checkInnNameMenus(createCpu,rom,party){
  const name=party.slice(0xc220,0xc224);
  for(let order=0;order<256;order++){
    const rows=[0,2,4,6].map(shift=>(order>>shift)&3);
    if(new Set(rows).size!==4)continue;
    const row=rows.indexOf(1);
    for(const [entry,after,dest] of [
      [0x5471,0x72fd+21*row,0xc81d+26*row],
      [0x5f51,0x7574+16*row,0xc855+60*row]
    ])checkWindow(entry,order,after,dest);
  }
  function checkWindow(entry,order,after,dest){
    const r=new Uint8Array(65536);
    r.set(party.subarray(0xc200,0xc380),0xc200);
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    r.set([0xcb,0,0xc9],0xc0e9);
    r[0xff88]=r[0x2100]=1;
    r[0xc2a0]=order;
    // Other members' names are not populated in the reward fixture.
    for(const addr of [0xc200,0xc240,0xc260])r.fill(0x8a,addr,addr+4);
    const ptr=a=>r[a]+256*r[a+1];
    const input=Symbol('input'),command=Symbol('command');
    const output=[];
    let copied=false,expanded=false,dispatch;
    const call=createCpu(a=>{
      const bank=r[0x2100];
      if([0x10,0x18,0xa4,0x1ad].includes(a) || (bank===1 && [0x5e77,0x5f2b].includes(a)))return 0xc9;
      if(a===0x1b9)throw input;
      if(a===0xc220 && call.save().pc===0x82){
        assert.deepEqual([bank,ptr(0xffa2)],[11,after]);
        copied=true;
      }
      if(a===0x1570 && copied && !expanded){
        assert.deepEqual(r.slice(0xc785,0xc789),name);
        assert.equal(ptr(0xc781),dest);
        expanded=true;
      }
      if(expanded && ptr(0xffa2)===0xc787 && (a===0x1330 || a===0xfb7)){
        dispatch=[a,call.save().registers[7]];
        throw command;
      }
      return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
    },(a,v)=>{
      if(expanded && a===dest+output.length && output.length<4)output.push(v);
      r[a]=v;
    },bootSP,0,0);
    const normal=name[0]===0xab;
    assert.throws(()=>call(entry),e=>e===(normal?input:command));
    assert.ok(expanded);
    if(normal)assert.deepEqual(output,[...name]);
    else {
      assert.deepEqual(output,[]);
      assert.deepEqual(dispatch,[name[0]===0x1e?0x1330:0xfb7,name[1]]);
    }
  }
}
