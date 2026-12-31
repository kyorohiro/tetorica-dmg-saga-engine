import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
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

async function testCpu(budget){
  if(!budget) return import(cpu);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget='+budget+';');
  assert.notEqual(extended,source,'Check the SM83 call budget');
  return import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
}

async function machine(keys=[],field=false){
  const {createCpu}=await testCpu(field?500000:0);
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
  },bootSP,0,0);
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

test('Local SM83: 01:E8 ending keeps the lock until startup clears work RAM',local,async()=>{
  const {createCpu}=await testCpu(4000000);
  const rom=readFileSync(file),ram=new Uint8Array(65536);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  // Same field and dialogue boundaries as the post-battle 01:E7 test.
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x20c8,0x3e4c,
    0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178,
    0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2]);
  const reset=new Error('after startup clear'), trace=[],writes=[];
  let first,last,skipped=0;
  const call=createCpu(a=>{
    if(ram[0xc2fe]&15){
      if(a===0x3039 || a===0x31e1 || (ram[0x2100]===1 && [0x5471,0x6686,0x67b6].includes(a)))
        assert.fail('ending reached field input or save menu');
      if(a===0x65e)ram[0xff89]=8;
    }
    if(a===0x200)assert.equal(ram[0xc2fe]&15,3);
    // Skip the movement wait after dispatch, retaining bank-stack unwinding.
    if(a===0x38da) skipped++;
    if(a>=0x38da && a<=0x38dc) return [0xc3,0x10,0x39][a-0x38da];
    if(skip.has(a)) return 0xc9;
    if(a===0x710){
      last=[ram[0x2100],ram[0xffa2]+256*ram[0xffa3]];
      first??=last;
    }
    if(a===0xc28 || (a===0x5036 && ram[0x2100]===1) || a===0x200)
      trace.push([a,ram[0xc354]]);
    if(a===0xff44) return 144;
    if(a===0x23b) throw reset;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    if(a>=0xe000 && a<0xfe00) a-=0x2000;
    return ram[a];
  },(a,v)=>{
    if(a>=0xe000 && a<0xfe00) a-=0x2000;
    assert.ok(a>=0x8000 || a===0x2100);
    if(a===0xc354) writes.push([trace.at(-1)?.[0],v]);
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  for(const progress of [0x39,0x3a]){
    call.restore(initial);
    ram.fill(0);
    skip.delete(0x3c93);
    ram[0xff88]=ram[0x2100]=7;
    ram[0xc354]=255;
    ram[0xc2a0]=0xe4;
    ram[0xc2fc]=progress;
    ram[0xc2fd]=0xef;
    ram[0xc2d9]=67;
    ram[0xc0a9]=38;
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    seedDialogueStack(ram);
    ram.set([0x4c,0x63],0xc2a5);
    ram.set([27,38,80,64],0xc42c);
    ram.set([0xbf,6],0xc442);
    call(0x391d);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x33,0x62]);
    assert.equal(ram[0xd660]>>7,Number(progress===0x3a));
    // Place directly south of placement 6. No reachability assumption.
    ram.set([27,22,80,64],0xc42c);
    ram[0xc436]=ram[0xc438]=1;
    skip.add(0x3c93);
    ram.fill(255,0xc442,0xc444);
    ram[0xff89]=1;
    if(progress===0x39){
      call(0x1a43);
      ram[0xff89]=0;
      call(0x1a43);
      assert.equal(first,undefined);
      assert.deepEqual(writes,[]);
      assert.equal(ram[0xc354],255);
    }else assert.throws(()=>call(0x1a43),e=>e===reset);
  }
  assert.ok(skipped>0);
  assert.deepEqual(first,[10,0x73fe]);
  assert.deepEqual(last,[10,0x7818]);
  assert.deepEqual(trace,[[0xc28,255],[0x5036,255],[0x200,255]]);
  assert.deepEqual(writes,[[0x200,0]]);
  assert.equal(ram[0xc2fe],0);
  assert.equal(ram[0xc354],0);
});

test('Local SM83: packed states 10 and 11 survive each save slot, not a reset',local,async()=>{
  const {ram,run,resetBoundary}=await machine();
  for(let slot=0;slot<3;slot++)for(let n=0;n<16;n++){
    ram.fill(0);
    const packed=((15-n)<<4)|n;
    ram[0xc2fe]=packed;
    run(0x67b6,slot);
    const address=0xa0fe+slot*0x180;
    assert.equal(ram[address],packed);
    assert.throws(()=>run(0x200),e=>e===resetBoundary);
    assert.equal(ram[0xc2fe],0);
    run(0x6759,slot);
    assert.equal(ram[0xc2fe],packed);
    run(0x6787);
    assert.equal(ram[0xc2fe],0);
    assert.equal(ram[address],packed);
  }
});

test('Local SM83: Start saves state 11 if field input is reached with it set',local,async()=>{
  const keys=[];
  const {ram,rom,run,visits}=await machine(keys,true);
  // Direct CALL signature across the entire ROM, including bank 1's confirmation branch.
  const sites=[];
  for(let i=0;i+2<rom.length;i++)
    if(rom[i]===0xcd && rom.readUInt16LE(i+1)===0x67b6)sites.push(i);
  assert.deepEqual(sites,[0x54f2]);
  for(const map of [0x5ff9,0x6233])for(const state of [0,1,2])for(const slot of [0,1,2]){
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=1;
    ram[0xc2fe]=0xa0|state;
    ram[0xc2a0]=0xe4;
    for(const addr of [0xc2a5,0xc44b])ram.set([map&255,map>>8],addr);
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set([0x3e,0,0xc3],0xc0e4);
    ram[0xff89]=8;
    keys.push(...Array(5).fill(128),1,...Array(slot).fill(128),1,1,2);
    run(0x3039);
    assert.deepEqual(keys,[]);
    assert.deepEqual(visits,[0x5471,0x6686,0x67b6]);
    assert.equal(ram[0xa0fe+slot*0x180],0xa0|state);
    assert.equal(ram[0xc2fe],0xa0|state);
  }
});
