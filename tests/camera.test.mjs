import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {fieldCamera,advanceCamera,openingField,placeBackground} from '../docs/reference/field.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeCamera} from './talk-helper.mjs';

function model(field,steps,native){
  const c=fieldCamera(field.player),bg=new Uint8Array(1024).fill(255);
  placeBackground(bg,field.terrain,c);
  const bytes=native(field,steps);
  assert.equal(bytes.length,steps.length*1033);
  return steps.map((step,i)=>{
    const edge=advanceCamera(c,step);
    if(edge)placeBackground(bg,field.terrain,edge);
    const state=[c.x,c.y,c.direction,c.offset&255,c.offset>>8,c.scy,c.scx,c.lcdY,c.lcdX];
    assert.deepEqual([...bytes.subarray(i*1033,i*1033+9)],state,'C camera '+i);
    assert.deepEqual(bytes.subarray(i*1033+9,(i+1)*1033),Buffer.from(bg),'C background '+i);
    return {state,bg:bg.slice()};
  });
}

test('Camera wraps both axes and separates edge transfer, shadow and LCD',t=>{
  const field={player:{x:31,y:19},terrain:Uint8Array.from({length:4096},(_,i)=>(i+(i>>6))&31)};
  const steps=Array.from({length:514},(_,i)=>i%16||i>=512?0:i<256?3:2);
  const frames=model(field,steps,nativeCamera(t));
  assert.deepEqual(frames[0].state,[25,15,3,30,0,0,8,0,8]);
  assert.deepEqual(frames[1].state.slice(5),[0,7,0,8]);
  assert.deepEqual(frames[2].state.slice(5),[0,6,0,7]);
  assert.deepEqual(frames.at(-1).state,[10,255,0,0,0,0,8,0,8]);
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: camera origin, tile map and LCD through continuous walks and reversals',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const field=openingField(project.files),native=nativeCamera(t);
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const scroll=memory.subarray(gb.scroll_shadow(),gb.scroll_shadow()+2);
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const bg=memory.subarray(gb.video_ram()+0x1800,gb.video_ram()+0x1c00);
  for(let f=1;f<=12840;f++)assert.ok(gb.frame(openingButtons(f)));
  const seed=memory.slice();
  for(const route of [[1,2],[2],[3,3,4,4],[4,4,3,3]]){
    memory.set(seed);
    const steps=[],keys=[];
    for(const [j,d] of route.entries()){
      if(j&&d!==route[j-1]){
        steps.push(0,0,0,0);
        keys.push(0,0,d,d);
      }
      steps.push(d,...Array(15).fill(0));
      keys.push(...Array(15).fill(d),route[j+1]===d?d:0);
    }
    // North reaches the exit on the arrival frame.
    const exit=route.length===1&&route[0]===2;
    if(!exit){
      steps.push(0,0,0);
      keys.push(0,0,0);
    }
    const frames=model(field,steps,native);
    for(let i=-22;i<frames.length;i++){
      const direction=keys[Math.max(0,i)];
      assert.ok(gb.frame([0,128,64,32,16][direction]));
      if(i<0)continue;
      const label=route.join(',')+' frame '+(12863+i);
      assert.deepEqual(frames[i].state,[r[0x42c],r[0x42d],r[0x43d],r[0x449],r[0x44a]-152,
        ...scroll,regs[2],regs[3]],label);
      assert.deepEqual(frames[i].bg,bg,label);
    }
    if(exit){
      assert.equal(r[0x2a5]+256*r[0x2a6],0x4833);
      assert.ok(gb.frame(0));
      assert.equal(r[0x2a5]+256*r[0x2a6],0x489d);
      assert.deepEqual([...r.slice(0x42c,0x42e)],[25,21]);
    }
  }
});
