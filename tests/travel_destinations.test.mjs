import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';
import {textRun} from '../docs/viewer/text.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

function setup(createCpu,rom,bank,read){
  const ram=new Uint8Array(65536);
  ram[0xff88]=ram[0x2100]=bank;
  ram.set([0xcb,0,0xc9],0xc0e9);
  ram.set([0x3e,0,0xc3],0xc0e4);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2f6]=0xb0;
  ram[0xc2fc]=0x34;
  ram.set([0x33,0x62],0xc2a5);
  const call=createCpu(a=>{
    const b=ram[0x2100], override=read(a,b);
    if(override!==undefined) return override;
    if(a>=0x8000) return ram[a];
    return rom[a<0x4000?a:(b-1)*0x4000+a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
    ram[a]=v;
  },bootSP,0,0);
  return {ram,call};
}

test('Local SM83: travel menu reads one 16-byte name per unlocked destination',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const skip=new Set([0xa4,0x10,0x18,0x1a9,0x1ad,0x5caa]); // video, waits, return after selection
  for(const id of [0x77,0xf3]) for(let last=0;last<16;last++){
    const names=[],keys=[...Array(last).fill(0x10),1];
    const {ram,call}=setup(createCpu,rom,1,(a,b)=>{
      if(skip.has(a)) return 0xc9;
      if(a===0x1a7) return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(b===15 && a>=0x76c0 && a<0x77c0) names.push(a);
    });
    ram[0xc207]=100;
    ram[0xc20f]=ram[0xcff0]=id;
    ram[0xc210]=3;
    ram[0xc302]=last<<4;
    call(0x5bc6);
    assert.equal(keys.length,0);
    assert.equal(ram[0xff8c],last);
    assert.deepEqual(names,Array.from({length:16*(last+1)},(_,i)=>0x76c0+i));
    const label=textRun(rom,15,0x76c0+16*last,16);
    assert.equal(label.length,16);
    assert.equal(label.unknown,0);
    assert.ok(label.text.trim());
  }
});

test('Local SM83: 00:60–6F transfer to 12 distinct maps via 0E:10–1F',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  // Same bounded test-only budget extension as item_runtime.test.mjs for large maps.
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source,'Check SM83 budget');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const visited=new Set();
  // Omit display, travel animation, waits and random NPC moves.
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,
    0x1ec2,0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x2d00]);
  for(let i=0;i<16;i++){
    const reads=[];
    const {ram,call}=setup(createCpu,rom,7,(a,b)=>{
      if(skip.has(a)) return 0xc9;
      if(b===7 && a>=0x6f80 && a<0x7000) reads.push(a);
    });
    ram[0xc302]=0xf0;
    ram.set([0x60+i,0],0xc442);
    call(0x391d);
    const pc=0x6fc0+4*i;
    assert.deepEqual(reads,[pc,pc+1,pc+2,pc+3]);
    const offset=0x18000+pc;
    const map=rom.readUInt16LE(offset), x=rom[offset+2], y=rom[offset+3];
    assert.ok(maps.some(m=>m.address===map));
    assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c]+5,ram[0xc42d]+4,ram[0xc436]],
      [map,x&63,y&63,x>>6]);
    visited.add(map);
  }
  assert.equal(visited.size,12);
});

async function entryProbe(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const skip=new Set([0x2ece,0x10,0xac,0x2f7f,0x1a97,0x3e5b]);
  function run(type,id,flag=0,selector=0){
    const reads=[], stop=Symbol();
    const {ram,call}=setup(createCpu,rom,7,(a,b)=>{
      if(skip.has(a)) return 0xc9;
      if(a===(type===14?0x1cae:0x070c)) throw stop;
      if(a>=0x4000 && a<0x8000) reads.push((b-1)*0x4000+a);
    });
    ram.set([id,type],0xc442);
    ram[0xff8b]=flag;
    ram[0xd90c]=selector;
    ram.fill(0x55,0xc800,0xcb00);
    assert.throws(()=>call(0x391d),e=>e===stop);
    return {ram,reads};
  }
  return {rom,maps,run};
}

test('Local SM83: 0E reads all byte indices, only 26 are observed transfers',local,async()=>{
  const {rom,maps,run}=await entryProbe();
  const refs=new Map(maps.flatMap(m=>m.refs.filter(r=>r.startsWith('0E:')).map(r=>[parseInt(r.slice(3),16),m.address])));
  assert.equal(refs.size,26);
  for(let id=0;id<256;id++){
    const {ram,reads}=run(14,id);
    const p=0x1ef80+4*id, target=rom.readUInt16LE(p), x=rom[p+2], y=rom[p+3];
    assert.deepEqual(reads,[p,p+1,p+2,p+3]);
    assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c],ram[0xc42d],ram[0xc436]],
      [target,((x&63)-5)&255,((y&63)-4)&255,x>>6]);
    if(id<10 || (id>=16 && id<32)) assert.equal(refs.get(id),target);
    else if(id<16) assert.deepEqual([target,x,y],[0x4800,0,0]);
  }
});

test('Local SM83: FF8B redirects dialogue before the special 00:70 initialization',local,async()=>{
  const {rom,maps,run}=await entryProbe();
  assert.equal(maps.length,219);
  for(const m of maps){
    assert.ok(!m.entries.some(e=>e.type===0 && e.arg===0x70));
    assert.ok(!m.rows.some(r=>r.type===0 && r.event===0x70));
  }
  function check(type,id,flag,selector,mode,p){
    const {ram,reads}=run(type,id,flag,selector);
    assert.deepEqual(reads,[p,p+1]);
    assert.equal(ram[0xffa0],mode);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],rom.readUInt16LE(p));
    assert.equal(ram[0xc77e],mode===4?0x14:0x20);
    assert.ok(ram.subarray(0xc800,0xcb00).every(v=>v===(mode===4?0xff:0x55)));
  }
  check(0,0x70,0,2,4,0x2c0e0);
  check(0,0x6f,0,2,1,0x2c0de);
  check(1,0x70,0,2,2,0x280e0);
  for(const type of [0,1,2,3]) for(const selector of [0,2])
    for(const flag of [1,0x80]) check(type,0x70,flag,selector,3,0x2e8a0+2*selector);
});

test('Local SM83: battle result selects defeat or victory text via D90C',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  for(const [survivor,id,target] of [[0xd501,0x59,0x6de8],[0xd001,0x5a,0x6df7]]){
    const stop=Symbol(), trace=[];
    const {ram,call}=setup(createCpu,rom,7,(a,b)=>{
      if(a===0x14fc) return 0xc9;
      // Jump from battle entry to the survivor check, omitting combat.
      if(b===13 && a>=0x4000 && a<=0x4002) return [0xc3,0x17,0x42][a-0x4000];
      if(b===13 && a===0x4217) trace.push(ram[0xff8b]);
      if(a===0x819) trace.push(ram[0xd90c]);
      if(b===11 && a>=0x68a0 && a<0x6a00) trace.push(a);
      if(a===0x70c) throw stop;
    });
    ram[survivor]=1;
    assert.throws(()=>call(0xef7),e=>e===stop);
    assert.deepEqual(trace,[255,id,0x68a0+2*id,0x68a1+2*id]);
    assert.equal(ram[0xffa0],3);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],target);
  }
});
