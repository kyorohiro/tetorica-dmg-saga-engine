import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

import {importProject} from '../docs/reference/project.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

test('Battle index covers direct scripts including normal returns',{skip:!existsSync(file)},async()=>{
  const project=await importProject(new Blob([readFileSync(file)]));
  const bytes=Array.from({length:256},(_,i)=>i);
  let total=0,returned=0;
  for(const id of project.ids){
    const calls=project.files.get('battles/'+id+'.json').events;
    const events=project.files.get('events/'+id+'.json')??[];
    const seen=new Set();
    for(const {eventIndex,initial,answers,bank,pc,argument} of calls){
      const {steps,end}=dialogue(project.rom,events[eventIndex].entry,Object.assign(new Uint8Array(32),initial),answers);
      const last=steps.at(-1);
      assert.deepEqual([end,last.bank,last.pc,last.encounter],['battle',bank,pc,argument]);
    }
    // Independently enumerate all observed comparison inputs, including
    // combinations that the lightweight viewer never tries during import.
    events.forEach(({entry},i)=>{
      if(entry.kind!=='script')return;
      function visit(initial,answers){
        assert.ok(answers.length<32);
        const {steps,end}=dialogue(project.rom,entry,Object.assign(new Uint8Array(32),initial),answers);
        const state=steps.find(s=>s.op===0x15 && !(s.id in initial));
        if(state){
          for(let k=0;k<16;k++)visit({...initial,[state.id]:k},answers);
          return;
        }
        const s=steps.at(-1);
        if(end==='battle'){
          total++;
          if(steps.some(step=>step.returned)) returned++;
          const call=calls.find(c=>c.eventIndex===i && c.bank===s.bank && c.pc===s.pc);
          assert.ok(call,id+' entry '+i);
          seen.add(call);
        }
        const opts={choice:[0,1],search:[0,1],creation:[0],battle:[0],selection:[...bytes.slice(0,17),255],
          counter:s?.op===0x44?[s.threshold,s.threshold^1]:bytes}[end];
        if(opts)for(const a of opts)visit(initial,[...answers,a]);
      }
      visit({},[]);
    });
    assert.equal(seen.size,calls.length);
  }
  assert.deepEqual([total,returned],[1275,0]);
});

test('SM83: fixed battle operands select the indexed enemy groups',local,async()=>{
  const rom=readFileSync(file);
  const project=await importProject(new Blob([rom]));
  const {createCpu}=await import(cpu);
  const r=new Uint8Array(65536);
  const done=Symbol('groups');
  const call=createCpu(pc=>{
    if(pc===0x2b86)throw done;
    if(pc<0x4000) return rom[pc];
    if(pc<0x8000) return rom[(r[0x2100]-1)*0x4000+pc];
    return r[pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100,a.toString(16));
    r[a]=v;
  },bootSP,0,0);
  const base=call.save();
  let cases=0;
  for(const id of project.ids){
    for(const route of project.files.get('battles/'+id+'.json').events){
      if(route.argument===255)continue;
      const at=(route.bank-1)*0x4000+route.pc;
      assert.equal(rom[at],9);
      assert.equal(rom[at+1],route.argument);
      const formation=project.files.get('formations/'+route.argument.toString(16).toUpperCase().padStart(2,'0')+'.json');
      for(let seed=0;seed<256;seed++){
        r.fill(0);
        r[0xff88]=r[0x2100]=route.bank;
        r[0xff8b]=1;
        r[0xffa2]=(route.pc+1)&255;
        r[0xffa3]=(route.pc+1)>>8;
        r[0xc0ab]=seed;
        call.restore(base);
        assert.throws(()=>call(0x0ede),e=>e===done,id);
        assert.equal(r[0xc7f3],route.argument);
        assert.equal(r[0xffb2],0x28);
        assert.equal(r[0xcfea],formation.flags);
        formation.groups.forEach(({enemy,min,max},i)=>{
          const roll=rom[0x3c000+((seed+i+1)&255)];
          assert.equal(r[0xcfe1+2*i],enemy);
          assert.equal(r[0xcfe0+2*i],min+roll%(max-min+1));
        });
        cases++;
      }
    }
  }
  assert.equal(cases,70*256);
});
