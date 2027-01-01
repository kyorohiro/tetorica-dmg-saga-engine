import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {importProject} from '../docs/reference/project.mjs';
import {initialField,openingField} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';

function native(t){
  const dir=mkdtempSync(join(tmpdir(),'placement-')),exe=join(dir,'field');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('cc',['-std=c99','-Wall','-Wextra','-Werror','engine/placement.c','tests/placement.c','-o',exe]);
  return (files,state=0)=>{
    const {terrain,tileCount}=files.get('maps/4833.json'),rows=files.get('npc/4833.json');
    const input=[];
    let u=0,v=0;
    for(const {op,x,y,first=0,second=0} of terrain.ops){
      if(op===2){u=x;v=y;}
      const points=op===5?terrain.arcs[Math.abs(x-u)+Math.abs(y-v)]:[];
      input.push(op,x,y,first,second,points.length,...points.flat());
    }
    assert.ok(rows.length<=16);
    input.push(0,tileCount,31,19,rows.length,state);
    for(const {x,y,condition} of rows){
      assert.equal(condition.id,0);
      input.push(x,y,condition.min,condition.max);
    }
    return new Uint8Array(execFileSync(exe,{input:Buffer.from(input)}));
  };
}

test('Placement: numbered event under an actor retains its layer and index',t=>{
  const files=new Map([
    ['maps/4833.json',{tileCount:1,entries:[],terrain:{ops:[
      {op:1,x:4,y:1,first:35},{op:1,x:2,y:1,first:3}]}}],
    ['npc/4833.json',[{x:4,y:1,condition:{id:0,min:2,max:2}}]]
  ]);
  const run=native(t);
  for(const state of [0,2]){
    const {cells}=initialField(files,'4833',{x:31,y:19},[state],[]);
    assert.equal(cells[66],64);
    assert.equal(cells[68],state===2?225:97);
    assert.deepEqual(run(files,state),cells);
  }
});

const path='w/roms/SaGa2.gb';
test('Rev 0: JS and C build D000–DFFF from two JSON files before movement',{skip:!existsSync(path)},async t=>{
  const run=native(t),project=await importProject(new Blob([readFileSync(path)]));
  const gb=(await WebAssembly.instantiate(readFileSync('docs/reference/player.wasm'))).instance.exports;
  gb._initialize();
  for(const x of [33,34,31]){
    const row=project.files.get('npc/4833.json')[0];
    Object.assign(row,{x,y:x===31?20:27});
    const files=new Map(['maps/4833.json','npc/4833.json'].map(k=>[k,JSON.parse(JSON.stringify(project.files.get(k)))]));
    const {cells,links,actors}=openingField(files);
    assert.equal(links.length,7);
    assert.equal(actors.length,4);
    assert.deepEqual(run(files),cells);
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    for(let f=1;f<=12840;f++)assert.ok(gb.frame(openingButtons(f)));
    assert.deepEqual(cells,new Uint8Array(gb.memory.buffer,gb.work_ram()+4096,4096));
  }
});
