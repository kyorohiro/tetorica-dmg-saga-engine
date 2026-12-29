import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);

const local={
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
};
async function machine(){
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if(a===0x5616 && ram[0x2100]===1) return 0xc9; // back to menu
    if(a<0x4000) return rom[a];
    if(a>=0x8000) return ram[a];
    const bank=ram[0x2100];
    assert.ok(bank===1 || bank===12);
    return rom[(bank-1)*0x4000+a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },0xfffe,0,0);
  ram[0xff88]=ram[0x2100]=1;
  return {rom,ram,call};
}

test('Local SM83: item counters during swaps and recovery',local,async()=>{
  const {rom,ram,call}=await machine();
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  const ids=new Set(rows.filter(r=>r.type===9 && r.event!==255).map(r=>r.event));
  assert.equal(ids.size,65);
  for(const id of ids){
    const initial=rom[0x33e80+id];
    const exempt=Boolean(rom[0x32f82+id*8]&128);
    for(const mode of [0,1,2,3]){
      ram[0xff88]=ram[0x2100]=1;
      ram[0xff9e]=mode;
      ram.set([id,13],0xc20f);
      ram.set([id,15],0xc2b9);
      const state=call.save();
      state.registers.set([0xc2,0x0f,0xc2,0xb9],2);
      call.restore(state);
      call(0x58cd);
      assert.equal(ram[0xc210],!exempt && (mode&1)?7:15);
      assert.equal(ram[0xc2ba],!exempt && (mode&2)?6:13);
    }
    ram[0xc205]=3;
    ram.fill(255,0xc211,0xc21f);
    ram[0xc210]=0;
    const state=call.save();
    state.registers[7]=0;
    call.restore(state);
    call(0x636c);
    assert.equal(ram[0xc210],exempt?0:initial>>1);
  }
});

test('Local SM83: menu selection sets halving flags and drops exhausted equipment',local,async()=>{
  const {rom,ram,call}=await machine();
  const empty=[255,255];
  function swap(){
    ram[0xff9e]=255; // must be cleared by 5685
    call(0x5685);
    return [ram[0xff9e],...ram.slice(0xc20f,0xc211),...ram.slice(0xc2b9,0xc2bb)];
  }
  function exchange(type,equipped,bag){
    ram.fill(0,0xc200,0xc400);
    ram[0xc205]=type;
    ram.set([0xf4,1,0xf4,1,80,80,80,80],0xc207);
    ram.fill(255,0xc20f,0xc21f);
    ram.set(equipped,0xc20f);
    ram.set(bag,0xc2b9);
    return swap();
  }
  for(const n of [1,2,3,13,50]){
    const gear=[0,n], incoming=[6,n];
    const half=n>>1;
    const removed=half?[0,half]:empty;
    assert.deepEqual(exchange(3,gear,empty),[2,...empty,...removed]);
    assert.deepEqual(exchange(3,empty,incoming),[1,6,half,...empty]);
    assert.deepEqual(exchange(3,gear,incoming),[3,6,half,...removed]);
    assert.deepEqual(exchange(0,gear,incoming),[0,...incoming,...gear]);
  }

  // The two transfers are independent. Keep the same RAM for removal.
  for(const n of [1,2,3,4,5,50]){
    assert.deepEqual(exchange(3,empty,[0,n]),[1,0,n>>1,...empty]);
    assert.deepEqual(swap(),[2,...empty,...(n<4?empty:[0,n>>2])]);
  }
  assert.deepEqual(exchange(3,empty,[0x13,1]),[1,0x13,0,...empty]);
  assert.deepEqual(swap(),[2,...empty,...empty]);
  for(const id of [0x53,0x54]){
    assert.deepEqual(exchange(3,empty,[id,1]),[1,id,1,...empty]);
    assert.deepEqual(swap(),[2,...empty,id,1]);
    assert.deepEqual(exchange(3,[id,0],empty),[2,...empty,...empty]);
  }
  assert.deepEqual(exchange(3,[0,1],[0x53,13]),[3,0x53,13,...empty]);
  assert.deepEqual(exchange(3,[0x53,13],[0,1]),[3,0,0,0x53,13]);
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  for(const id of new Set(rows.filter(r=>r.type===9 && r.event!==255).map(r=>r.event))){
    const initial=rom[0x33e80+id];
    const exempt=rom[0x32f82+id*8]&128;
    const worn=exempt?initial:initial>>1;
    const left=exempt?worn:worn>>1;
    assert.deepEqual(exchange(3,empty,[id,initial]),[1,id,worn,...empty],id.toString(16));
    assert.deepEqual(swap(),[2,...empty,...(left?[id,left]:empty)],id.toString(16));
  }
});
