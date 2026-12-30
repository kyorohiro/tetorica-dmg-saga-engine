import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: B after 00:8C branches on 1B and records bit 3A',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570,
    0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,
    0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  for(const stage of [3,4,5]) for(let initial=0;initial<16;initial++){
    const r=new Uint8Array(65536), trace=[];
    const word=a=>r[a]+256*r[a+1];
    const call=createCpu(a=>{
      if(skip.has(a)) return 0xc9;
      if(a===0x710) trace.push([r[0x2100],word(0xffa2)]);
      return a<0x4000?rom[a]:a<0x8000?rom[(r[0x2100]-1)*0x4000+a]:r[a];
    },(a,v)=>{
      assert.ok(a===0x2100 || a>=0xc000 || (a>=0x9800 && a<0xa000));
      r[a]=v;
    },bootSP,0,0);
    r[0x2100]=r[0xff88]=7;
    r.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(r);
    r[0xc2f6]=0xa0;
    r[0xc2fc]=stage<<4;
    r[0xc2fd]=0xf3;
    r[0xc302]=0xd0;
    r[0xc303]=0xa0|initial;
    r.set([0xf9,0x5f],0xc2a5);
    r.set([0x8c,0],0xc442);
    call(0x391d);
    const value=stage===3?1:initial;
    assert.equal(word(0xc2a5),0x60a8);
    assert.equal(r[0xc303],0xa0|value);
    assert.equal(r[0xc324],0);
    const state=Uint8Array.from({length:32},(_,i)=>(r[0xc2f6+(i>>1)]>>(i%2?0:4))&15);
    const d=dialogue(rom,scriptEntry(rom,0,0x58),state,[]);
    assert.equal(d.end,'finished');
    const expected=d.steps.flatMap(s=>Array.from({length:s.run?.length??1},(_,i)=>[s.bank,s.pc+i]));
    assert.deepEqual(expected.slice(9,12),[[11,0x565b],[10,0x7c86],[10,value===1?0x7c89:0x7c8d]]);
    assert.deepEqual(d.steps.filter(s=>s.op===0x4b).map(s=>[s.pc,s.bit,s.target]),
      value===1?[[0x7f93,0x3a,0x46d8]]:[]);
    for(const key of [0,2,0,2]){
      trace.length=0;
      r[0xff89]=key;
      call(0x3039);
      assert.deepEqual(trace,key?expected:[]);
      assert.equal(r[0xc303],0xa0|value);
      if(key) assert.equal(r[0xc324],value===1?4:0);
    }
  }
});
