import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {baseline} from '../docs/viewer/maps.mjs';
import {bootSP} from './sm83_stack.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

// Match the local terrain tests: boot clears VRAM and exceeds the GBS budget.
test('Local SM83: title opening text and sound selector from joypad input',local,async()=>{
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=600000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const A=1,B=2,select=4,start=8,right=16,left=32,up=64,down=128;
  const chord=B|select|start;
  function run(saved,keys,steps=[]){
    const ram=new Uint8Array(65536);
    if(saved)ram.set([0x1b,0xe4],0xa781); // marker only, no save contents
    const read=a=>a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    const requests=[],opening=[];
    let title=false,entered=false,pad=0,frames=0;
    function write(a,v){
      assert.ok(a>=0x8000 || a===0x2100 || a===0,a.toString(16));
      if(entered && (a===0xffb2 || a===0xffb0))requests.push([a,v]);
      ram[a]=v;
    }
    // One input scan at each wait. Isolate interrupt registers from the menu.
    const poll=createCpu(a=>{
      if(a===0xff00)return 255^(ram[a]===0x20?pad>>4:pad&15);
      if(a===0x176f)return 0xc9; // after reset check, before sprites
      return read(a);
    },write,0xfffe,0,0);
    const stop=Symbol('end of input');
    const pads=steps.flatMap(key=>[0,0,0,key,key,key]);
    const call=createCpu(a=>{
      if(a===0x18)return 0xc9; // DMA
      if(a===0x10){
        if(title){
          if(entered)pad=pads.shift()??0;
          else pad=keys;
          if(++frames>12+steps.length*6)throw stop;
        }
        poll(0x1738);
        return 0xc9;
      }
      if(title && keys===A){
        if(a===0x68d3 && ram[0x2100]===1) opening.push(a);
        if(a===0x70c && opening.length===1) opening.push(ram[0xffa0],ram[0xffa2]+256*ram[0xffa3]);
        if(ram[0x2100]===1 && a===0x68d4){
          opening.push(ram[0xc77e],ram.slice(0xc800,0xcb00).some(v=>v!==255));
        }
        if(ram[0x2100]===1 && a===0x68e6){
          for(let row=0;row<32;row++){
            const src=0xc800+20*row, dst=0x9800+32*row;
            assert.deepEqual(ram.slice(dst,dst+20),ram.slice(src,src+20));
          }
          opening.push(a);
          throw stop;
        }
      }
      if(ram[0x2100]===1){
        if(a===0x68a6)title=true;
        if(a===0x6999 && !entered){
          assert.equal(ram[0xff8c],255);
          assert.equal(ram[0xff89]&chord,chord);
          entered=true;
          assert.equal(ram[0xff9b],Number(saved));
          if(!steps.length)throw stop;
        }
        if(a===0x6a1c)throw stop;
      }
      return read(a);
    },write,bootSP,0,0);
    assert.throws(()=>call(0x200),e=>e===stop);
    assert.ok(title);
    return {entered,requests,opening};
  }
  assert.deepEqual(run(false,A).opening,[0x68d3,4,0x57a2,20,true,0x68e6]);
  for(const saved of [false,true]){
    for(let keys=0;keys<=chord;keys+=2)
      assert.equal(run(saved,keys).entered,keys===chord);
    assert.deepEqual(run(saved,chord,[left,down,left,left,A]).requests,[[0xffb2,saved?2:1],[0xffb0,saved?1:2]]);
    assert.deepEqual(run(saved,chord,[right,up,right,A]).requests,[[0xffb2,57],[0xffb0,19]]);
  }
});
