import {bootSP} from './sm83_stack.mjs';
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
test('通常歩行で同じマスを目指すプレイヤーとNPCの占有順',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const target=0xd000+4*64+6;
  function trial(key,occupied=false){
    const ram=new Uint8Array(65536),trace=[];
    ram[0xff88]=ram[0x2100]=7;
    ram[0xc438]=1;
    ram[0xc442]=ram[0xc443]=255;
    ram[0xc42e]=80;
    ram[0xc42f]=64;
    ram[0xc43e]=ram[0xc43f]=1;
    for(let slot=1;slot<16;slot++) ram[0xc600+slot*16]=128;
    ram.set([7,0,4,0],0xc600);
    ram[target-1]=ram[target+1]=128;
    if(occupied) ram[target]=128;
    ram[0xff89]=key;
    // Draw success, slot zero, left. Keep both movement and occupancy checks.
    const draws=[0,0,2];
    const call=createCpu(a=>{
      if(a===0x16b) return 0x3e;
      if(a===0x16c) {assert.ok(draws.length);return draws.shift();}
      if(a===0x16d) return 0xc9;
      if([0x26d5,0x2718,0x2fbf,0x3249,0x3291,0x344b,0x353b,0x391d,0x3b2e,0x3183].includes(a)) trace.push(a.toString(16));
      if([0x212c,0x2178,0x1fab,0x1a6f,0x28a1,0x3c93,0x3cab,0x2a5d].includes(a)) return 0xc9;
      if(a<0x4000) return rom[a];
      if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
      return ram[a];
    },(a,v)=>{
      if(a>=target-1 && a<=target+1) trace.push([a-target,v]);
      ram[a]=v;
    },bootSP,0,0);
    call(0x1a43);
    assert.equal(draws.length,0);
    assert.equal(ram[target],128);
    return {trace,scroll:ram[0xc43d],offset:ram[0xc601]};
  }
  const start=['26d5','2fbf','3249','3291','344b','353b',[1,0],[0,128],'391d'];
  assert.deepEqual(trial(0),{trace:start,scroll:0,offset:255});
  assert.deepEqual(trial(16),{
    trace:['26d5','2718',...start.slice(1),'3b2e',[-1,0],[0,128]],scroll:4,offset:255,
  });
  assert.deepEqual(trial(16,true),{
    trace:['26d5','2718','3183','2fbf','3249','3291','344b',[1,128],'391d'],scroll:0,offset:0,
  });
});
