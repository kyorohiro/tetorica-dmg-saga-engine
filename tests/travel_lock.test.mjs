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

async function machine(keys=[]){
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536), writes=[];
  let enabled=false;
  const resetBoundary=new Error('startup cleared C100–CDFF');
  const call=createCpu(a=>{
    if([0x5e35,0x5e43,0x10,0x18,0x5f0e,8,0x6726].includes(a)) return 0xc9; // display only
    if(a===0x1a7) return 0x3e;
    if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    if(a===0x1a9) return 0xc9;
    if(a===0x23b) throw resetBoundary;
    if(a<0x8000) return rom[a]; // ROM0 and bank 1 only
    if(a>=0xa000 && a<0xc000) assert.ok(enabled);
    return ram[a];
  },(a,v)=>{
    if(a===0){enabled=v===10;return;}
    assert.ok(a>=0xa000);
    if(a<0xc000) assert.ok(enabled);
    if(a===0xc354) writes.push(v);
    ram[a]=v;
  },0xfffe,0,0);
  const initial=call.save();
  function run(pc,a=0){
    const state={...initial,registers:initial.registers.slice()};
    state.registers[7]=a;
    call.restore(state);
    writes.length=0;
    call(pc);
    assert.ok(!enabled);
  }
  return {ram,rom,run,writes,resetBoundary};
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
