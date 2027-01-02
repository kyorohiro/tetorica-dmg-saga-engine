import assert from 'node:assert/strict';
import {inventory} from '../docs/viewer/maps.mjs';
import {bootSP} from './sm83_stack.mjs';

// Run the counter and equipment menus in a snapshot, returning their party changes.
export function buyDoor(createCpu,rom,party){
  const r=party.slice();
  const bag=r.slice(0xc2b9,0xc2d9);
  const slot=bag.findIndex((id,i)=>i%2===0 && id===255);
  assert.ok(slot>=0);
  assert.deepEqual([...r.slice(0xc2a2,0xc2a5)],[0x88,0x13,0]);
  const vendors=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>
    m.rows.filter(row=>row.type===4 && row.event===0x14).map(row=>({map:m.address,...row})));
  const always=vendors.filter(v=>v.condition.min===0 && v.condition.max===15);
  assert.deepEqual(always.map(v=>[v.map,v.x,v.y]),[[0x61a5,25,28],[0x61a5,25,29]]);
  assert.equal(vendors.length,16);
  for(const v of vendors.filter(v=>v.map!==0x61a5))
    assert.deepEqual(v.condition,{id:0x18,min:14,max:15});
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,
    0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178,0x14ee,0xe75]);
  const stop=Error('shop checkpoint');
  let target=0x64ad;
  const call=createCpu(a=>{
    const bank=r[0x2100];
    if(bank===1 && a===target) throw stop;
    if(a===0x3844 || a===0x3887)return 0;
    if(skip.has(a) || (bank===1 && a===0x5616))return 0xc9;
    return a>=0x8000?r[a]:rom[a<0x4000?a:(bank-1)*0x4000+a];
  },(a,v)=>{assert.ok(a>=0xc000 || a===0x2100);r[a]=v;},bootSP,0,0);
  const initial=call.save();
  const enter=pc=>{
    call.restore(initial);
    r[0x2100]=r[0xff88]=1;
    call(pc);
  };
  r[0xff89]=64;
  assert.throws(()=>call(0x1a43),e=>e===stop);
  // Supply cursor choices only. The ROM loads the price and transfers both bytes.
  r[0xff89]=0;
  assert.deepEqual([r[0xc442],r[0xc443]],[always[1].event,4]);
  assert.deepEqual([...r.slice(0xc72b,0xc72d)],[0x77,3]);
  r[0xff8c]=7;
  target=0x6568;
  assert.throws(()=>enter(0x652c),e=>e===stop);
  assert.deepEqual([...r.slice(0xc2a2,0xc2a5)],[0,0,0]);
  assert.deepEqual([...r.slice(0xc2b9+slot,0xc2bb+slot)],[0x77,3]);
  r[0xc709]=r[0xc350]=0;
  r[0xc34e]=slot/2;
  enter(0x5685);
  assert.deepEqual([...r.slice(0xc20f,0xc211)],[0x77,3]);
  assert.deepEqual([...r.slice(0xc2b9+slot,0xc2bb+slot)],[255,255]);
  party.set(r.subarray(0xc200,0xc2d9),0xc200);
}
