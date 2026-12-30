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
