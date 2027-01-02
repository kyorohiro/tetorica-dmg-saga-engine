import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {importProject} from '../docs/reference/project.mjs';
import {drawTiles,executionLength} from '../docs/viewer/terrain.mjs';

function compareNative(t,cases){
  const dir=mkdtempSync(join(tmpdir(),'terrain-')),exe=join(dir,'draw');
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  execFileSync('cc',['-std=c99','-Wall','-Wextra','-Werror','engine/placement.c','tests/terrain_runtime.c','-o',exe]);
  const bytes=[];
  for(const {terrain,state} of cases){
    bytes.push(...state);
    let u=0,v=0;
    for(const {op,x,y,first,second,id,min,max} of terrain.ops){
      if(op===2){u=x;v=y;}
      const arc=op===5?terrain.arcs?.[Math.abs(x-u)+Math.abs(y-v)]??[]:[];
      if(op===10)bytes.push(op,id,min,max,0,0);
      else bytes.push(op,x,y,first,second,arc.length,...arc.flat());
    }
    bytes.push(0,0,0,0,0,0);
  }
  const result=execFileSync(exe,{input:Buffer.from(bytes),maxBuffer:16*1024*1024});
  let offset=0;
  for(const {label,terrain,state} of cases){
    const count=executionLength(terrain,state);
    function check(limit){
      const cells=drawTiles(terrain,state,null,limit);
      assert.deepEqual(new Uint8Array(result.subarray(offset,offset+4096)),cells,label+' C step '+limit);
      offset+=4096;
    }
    for(let i=0;i<count-1;i++)if(terrain.ops[i].op===5)check(i+1);
    check(count);
    assert.equal(result.readUInt16LE(offset),count,label);
    offset+=2;
  }
  assert.equal(offset,result.length);
}

test('C terrain handles reversed borders, clipped long circles and inclusive state limits',t=>{
  const terrain={ops:[
    {op:2,x:13,y:15},{op:3,x:0,y:2,first:1,second:2},
    {op:10,id:2,min:3,max:5},{op:5,x:5,y:15,first:3},
    {op:2,x:1,y:2},{op:5,x:10,y:9,first:4}
  ]};
  compareNative(t,[2,3,5,6].map(value=>{
    const state=new Uint8Array(16);
    state[2]=value;
    return {terrain,state,label:'state '+value};
  }));
});

const path='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83?pathToFileURL(process.env.TETORICA_SM83)
  :new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
test('Rev 0 terrain streams match SM83 before event tagging and after each circle',
  {skip:!existsSync(path)||!existsSync(cpu)},async t=>{
  const {files,rom}=await importProject(new Blob([readFileSync(path)]));
  // Long fills exceed the GBS player's per-call limit. Only change this test instance.
  const src=readFileSync(cpu,'utf8').replace('budget=100000;','budget=1500000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
  const ram=new Uint8Array(65536),grid=ram.subarray(0xd000,0xe000);
  let steps,checkCircle,circles=0;
  const call=createCpu(a=>{
    if(a===0x2253)checkCircle(steps++);
    return a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
  },(a,v)=>ram[a]=v,0xcf00,0,0);
  const streams=new Map(),cases=[];
  let maps=0;
  for(const [name,file] of files)if(name.startsWith('maps/')){
    maps++;
    streams.set(file.terrain.offset,file.terrain);
  }
  for(const terrain of streams.values()){
    const ids=new Set(terrain.ops.filter(o=>o.op===10).map(o=>o.id));
    assert.ok(ids.size<=1);
    const [id]=ids;
    for(let value=0;value<(ids.size?16:1);value++){
      const label=terrain.offset.toString(16)+' state '+id+'='+value;
      const state=new Uint8Array(16);
      ram.fill(0);
      if(ids.size){
        state[id]=value;
        ram[0xc2f6+(id>>1)]=value<<(id%2?0:4);
      }
      ram[0xc44e]=terrain.offset;
      ram[0xc44f]=terrain.offset>>8;
      steps=0;
      checkCircle=i=>{
        if(terrain.ops[i-1]?.op!==5)return;
        circles++;
        assert.deepEqual(grid,drawTiles(terrain,state,null,i),label+' SM83 step '+i);
      };
      call(0x2232);
      assert.equal(steps,executionLength(terrain,state),label);
      assert.deepEqual(grid,drawTiles(terrain,state),label);
      cases.push({label,terrain,state});
    }
  }
  t.diagnostic(JSON.stringify({maps,streams:streams.size,cases:cases.length,circles}));
  assert.deepEqual([maps,streams.size,cases.length],[219,164,344]);
  compareNative(t,cases);
});
