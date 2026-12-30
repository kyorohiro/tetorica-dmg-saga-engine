import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

async function machine(keys=[],field=false){
  let module=cpu;
  if(field){
    // One field call also executes the slot previews, checksum, save and menu return.
    const source=readFileSync(cpu,'utf8');
    const extended=source.replace('budget=100000;', 'budget=500000;');
    assert.notEqual(extended,source,'Check the SM83 call budget');
    module='data:text/javascript;base64,'+Buffer.from(extended).toString('base64');
  }
  const {createCpu}=await import(module);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536), writes=[];
  let enabled=false;
  const resetBoundary=new Error('startup cleared C100–CDFF');
  const visits=[];
  const call=createCpu(a=>{
    if(field){
      if(a>=0xe000 && a<0xfe00) a-=0x2000;
      if([0x10,0x18,0xa4,0x1ad,0x1f23].includes(a)) return 0xc9;
      if(a>=0x4000 && a<0x8000){
        if(ram[0x2100]!==1) return rom[(ram[0x2100]-1)*0x4000+a];
        if([0x5e77,0x5eb1,0x5f2b,0x6726].includes(a)) return 0xc9;
        if([0x5471,0x6686,0x67b6].includes(a)) visits.push(a);
      }
    }else if([0x5e35,0x5e43,0x10,0x18,0x5f0e,8,0x6726].includes(a)) return 0xc9; // display only
    if(a===0x1a7) return 0x3e;
    if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    if(a===0x1a9) return 0xc9;
    if(a===0x23b) throw resetBoundary;
    if(a<0x8000) return rom[a]; // ROM0 and bank 1 only
    if(a>=0xa000 && a<0xc000) assert.ok(enabled);
    return ram[a];
  },(a,v)=>{
    if(a===0){enabled=v===10;return;}
    if(field && a>=0xe000 && a<0xfe00) a-=0x2000;
    assert.ok(a>=0xa000 || (field && (a>=0x9800 || a===0x2100)));
    if(a>=0xa000 && a<0xc000) assert.ok(enabled);
    if(a===0xc354) writes.push(v);
    ram[a]=v;
  },0xfffe,0,0);
  const initial=call.save();
  function run(pc,a=0){
    const state={...initial,registers:initial.registers.slice()};
    state.registers[7]=a;
    call.restore(state);
    writes.length=visits.length=0;
    call(pc);
    assert.ok(!enabled);
  }
  return {ram,rom,run,writes,resetBoundary,visits};
}

test('Local SM83: travel lock persists through actual save, reset and load of each slot',local,async()=>{
  const {ram,rom,run,writes,resetBoundary}=await machine();
  for(let slot=0;slot<3;slot++){
    ram.fill(0);
    ram[0xc302]=0xd0;
    run(rom.readUInt16LE(0x13d7+2*0x4c));
    assert.deepEqual(writes,[255]);
    run(0x67b6,slot);
    assert.deepEqual(writes,[]);
    const saved=0xa000+slot*0x180;
    assert.equal(ram[saved+0x154],255);
    assert.throws(()=>run(0x200),e=>e===resetBoundary);
    assert.deepEqual(writes,[0]);
    assert.equal(ram[0xc302],0);
    run(0x6759,slot);
    assert.deepEqual(writes,[255]);
    assert.equal(ram[0xc302],0xd0);
    run(0x6787);
    assert.deepEqual(writes,[0]);
    assert.equal(ram[saved+0x154],255);
  }
});

test('Local SM83: previewing other saves cannot unlock travel on cancel or selection',local,async()=>{
  const keys=[];
  const {ram,run,writes}=await machine(keys);
  for(let slot=0;slot<3;slot++){
    ram[0xc354]=slot===1?255:0;
    run(0x67b6,slot);
  }
  for(const lock of [0,255]) for(const choice of [0,1,2,255]){
    ram[0xc354]=lock;
    ram[0xff9b]=0;
    const down=choice===255?2:choice;
    keys.push(...Array(down).fill(0x80),choice===255?2:1);
    run(0x6686);
    assert.equal(keys.length,0);
    assert.equal(ram[0xff8c],choice);
    assert.equal(ram[0xa754],lock);
    assert.equal(ram[0xc354],lock);
    assert.deepEqual(writes,[0,255,0,0,...[255,0].slice(0,down),lock]);
  }
});

test('Local SM83: adjacent cursor slots and their bulk clear stop before the travel lock',local,async()=>{
  const {ram,rom,run,writes}=await machine();
  // Syntactic search over the whole dump, not a disassembly of executable paths.
  for(const address of [0xc354,0xe354]){
    const hits=[];
    for(let i=0;i+2<rom.length;i++){
      if([0xea,0xfa,0x08,0x01,0x11,0x21,0x31].includes(rom[i]) && rom.readUInt16LE(i+1)===address)
        hits.push(i);
    }
    assert.deepEqual(hits,address===0xc354?[0xc36,0x5c96]:[]);
  }
  ram.fill(255,0xc340,0xc355);
  run(0x5e5a);
  assert.deepEqual(writes,[]);
  assert.deepEqual(ram.slice(0xc34a,0xc354),new Uint8Array(10));
  assert.equal(ram[0xc349],255);
  assert.equal(ram[0xc354],255);
  // Enumerate the direct callers of cursor save/clear within ROM bank 1.
  const slots=new Set();
  for(let i=0x4000;i<0x7ffe;i++){
    if(![0xcd,0xc3].includes(rom[i]) || ![0x527c,0x5287].includes(rom.readUInt16LE(i+1))) continue;
    if(i===0x6ba9){
      for(let order=0;order<256;order++){
        ram[0xc2a0]=order;
        for(let actor=0;actor<5;actor++){
          ram[0xc709]=actor;
          ram[0xff8c]=255;
          ram.fill(255,0xc340,0xc34a);
          run(0x6ba3); // FF8C=FF returns immediately after saving the cursor
          const slot=actor===4?4:(order>>(2*actor))&3;
          assert.equal(ram[0xc340+2*slot],0);
          assert.equal(ram[0xc341+2*slot],0);
          assert.deepEqual(writes,[]);
        }
      }
    }else{
      assert.equal(rom[i-2],0x3e);
      slots.add(rom[i-1]);
    }
  }
  assert.deepEqual([...slots].sort(),[5,6,7,8]);
  assert.equal(ram[0xc354],255);
});

test('Local SM83: Start permits saving while locked and both cancel paths preserve the lock',local,async()=>{
  const keys=[];
  const {ram,run,writes,visits}=await machine(keys,true);
  const down=0x80, accept=1, cancel=2;
  for(const lock of [0,255]) for(const progress of [0x39,0x3a]){
    for(const map of [[0x4c,0x63],[0x33,0x62]]) for(const slot of [0,1,2]) for(const action of ['save','cancel-slot','cancel-confirm']){
      ram.fill(0);
      ram[0xff88]=ram[0x2100]=1;
      // All previews temporarily load the opposite lock value.
      ram[0xc354]=255-lock;
      for(let i=0;i<3;i++) run(0x67b6,i);
      const before=ram.slice(0xa000,0xa480);
      ram[0xc354]=lock;
      ram[0xc2fc]=progress;
      ram[0xc2a0]=0xe4;
      ram.set(map,0xc2a5);
      ram.set(map,0xc44b);
      ram.set([0xcb,0,0xc9],0xc0e9);
      ram.set([0x3e,0,0xc3],0xc0e4);
      ram[0xff89]=8; // Start
      keys.push(...Array(5).fill(down),accept,...Array(slot).fill(down));
      if(action==='save') keys.push(accept,accept);
      if(action==='cancel-slot') keys.push(cancel);
      if(action==='cancel-confirm') keys.push(accept,cancel,cancel);
      keys.push(cancel);
      run(0x3039);
      assert.equal(keys.length,0);
      const expectedVisits=[0x5471,0x6686];
      const expectedWrites=[...Array(4+slot).fill(255-lock),lock];
      if(action==='save') expectedVisits.push(0x67b6);
      if(action==='cancel-confirm'){
        expectedVisits.push(0x6686);
        expectedWrites.push(...Array(4).fill(255-lock),lock);
      }
      assert.deepEqual(visits,expectedVisits);
      assert.deepEqual(writes,expectedWrites);
      assert.equal(ram[0xc354],lock);
      for(let i=0;i<3;i++){
        const offset=i*0x180, saved=0xa000+offset;
        if(i===slot && action==='save'){
          assert.equal(ram[saved+0x154],lock);
          assert.equal(ram[saved+0xfc],progress);
          assert.deepEqual([...ram.slice(saved+0xa5,saved+0xa7)],map);
        }else assert.deepEqual(ram.slice(saved,saved+0x180),before.slice(offset,offset+0x180));
      }
    }
  }
});
