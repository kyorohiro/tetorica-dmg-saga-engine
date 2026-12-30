import {bootSP,seedDialogueStack} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';
import {dialogue} from "../docs/viewer/dialogue.mjs";
import {scriptEntry} from "../docs/viewer/movement.mjs";

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'通常版ROMが必要':!existsSync(cpu)?'TETORICA_SM83を指定':false};

test('状態01の更新を秘宝取得とつなぎ、各書込直後に4A0Aを再配置する',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const map=address=>maps.find(m=>m.address===address);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if([0x367b,0x1b66,0x3c93].includes(a))return 0xc9;
    if(a<0x4000)return rom[a];
    if(a<0x8000)return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram.set([0xcb,0,0xc9],0xc0e9);
  function run(pc,regs){
    const s=call.save();
    s.registers.set(regs);
    call.restore(s);
    call(pc);
  }
  const state=()=>Uint8Array.from({length:32},(_,i)=>
    (ram[0xc2f6+(i>>1)]>>(i%2?0:4))&15);
  const observed=[];
  function inspect(){
    const saved=ram.slice(),cpuState=call.save();
    const rows=map(0x4a0a).rows,pc=rows[0].pc;
    ram[0xff88]=ram[0x2100]=7;
    run(0x339a,[0,0,0xc6,0,pc>>8,pc&255]);
    const slots=[];
    for(let p=0xc600;p<0xc700;p+=16){
      if(!(ram[p]&128)&&(ram[p]&63)===18&&(ram[p+2]&63)===12){
        const matches=rows.filter(r=>r.type===ram[p+10]&&r.event===ram[p+9]);
        assert.equal(matches.length,1);
        slots.push([matches[0].number,ram[p+10],ram[p+9]]);
      }
    }
    const n=state()[1];
    const index=[0,0,0,1,1,2,2,null,null,null,null,null,null,3,4,5][n];
    assert.deepEqual(slots,index===null?[]:[[11+index,1,[0x2f,0x38,0x30,0x31,0x32,0x33][index]]]);
    observed.push(n);
    ram.set(saved);
    call.restore(cpuState);
  }
  function boxes(address,ids,beforeLast){
    const rows=map(address).rows.filter(r=>r.type===10);
    assert.deepEqual(rows.map(r=>r.event),ids);
    for(const row of rows){
      if(row===rows.at(-1))beforeLast?.();
      ram[0xff88]=ram[0x2100]=7;
      ram.set(rom.subarray(0x18000+row.pc,0x18000+row.pc+6),0xd000);
      ram[0xd006]=255;
      run(0x339a,[0,0,0xc6,0,0xd0,0]);
      assert.equal(ram[0xc600]&128,0);
      run(0x3104,[10,row.event,0,0,0xc6,10]);
    }
  }
  function event(address,id,total,writes=[]){
    const type=id>>8,arg=id&255,m=map(address);
    assert.ok([...m.entries,...m.rows].some(r=>r.type===type&&(r.event??r.arg)===arg));
    const answers=[0x19,0x12e,0x44].includes(id)?[ram[0xc2d9]]:Array(16).fill(0);
    const {steps,end}=dialogue(rom,scriptEntry(rom,type,arg),state(),answers);
    assert.equal(end,'finished',id.toString(16));
    const actual=[];
    for(const [i,s] of steps.entries()){
      if(![0x12,0x13,0x14,0x15,0x1a].includes(s.op)&&s.events?.[0]?.type!==10)continue;
      ram[0xff88]=ram[0x2100]=s.bank;
      ram.set([s.pc&255,s.pc>>8],0xffa2);
      call(0x710);
      if(s.op===0x15||s.op===0x1a)assert.equal(ram[0xffa2]+256*ram[0xffa3],steps[i+1].pc);
      if(s.after!=null){
        assert.equal(state()[s.id],s.after);
        if(s.id===1){
          actual.push((s.bank<<16)|s.pc);
          inspect();
        }
      }
    }
    assert.deepEqual(actual,writes);
    assert.equal(ram[0xc2d9],total);
  }
  inspect();
  event(0x4800,1,1);
  event(0x48d5,0x117,1,[0x0a441f]);
  event(0x48d5,0x14,1,[0x0b48c9]);
  event(0x4a0a,0x12f,1,[0x0a4778]);
  event(0x4ada,0x16,1,[0x0b492f]);
  boxes(0x4ada,[0,1,2]);
  event(0x4ada,0x17,4,[0x0b494a]);
  event(0x4a7c,0x136,4,[0x0a4914]);
  event(0x4a0a,0x130,4,[0x0a47e9]);
  event(0x4bd4,0x13a,4,[0x0a49c0]);
  boxes(0x4bd4,[3,4,5],()=>{
    const saved=ram.slice(),cpuState=call.save();
    event(0x4bd4,0x19,6);
    assert.equal(state()[1],8);
    ram.set(saved);
    call.restore(cpuState);
  });
  event(0x4bd4,0x19,7,[0x0b4965,0x0b496e,0x0b4976]);
  event(0x4c1d,0x43,7,[0x0a4324,0x0a435c]);
  event(0x4deb,0x14d,14,[0x0a4d67]);
  event(0x4a0a,0x12e,15);
  event(0x4e63,0x153,16);
  boxes(0x4f06,[0,7]);
  event(0x4e27,0x44,18);
  assert.equal(state()[1],14);
  for(let i=0;i<6;i++)event(0x4f5a+18*i,0x1f+i,19+i);
  event(0x4fc6,0x25,25,[0x0b4a0f]);
  assert.deepEqual(observed,Array.from({length:16},(_,i)=>i));
});

test('状態01の変更と4A0Aでの会話',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const textSkips=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || textSkips.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<160 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  ram[0xff44]=0x90;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2fd]=0xff;
  ram.fill(255,0xc2b9,0xc2d9);
  const initial=ram.slice(),cp=call.save();
  const pos=()=>[ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  function enter(n){
    ram.set(initial);
    call.restore(cp);
    events.length=transfers.length=0;
    ram[0xc2f6]=n;
    ram.set([0x07,0x48],0xc2a5);
    ram.set([0x24,5],0xc442);
    call(0x391d);
    assert.deepEqual(pos(),[0x4a0a,18,23]);
    walk('U'.repeat(10));
    assert.deepEqual(pos(),[0x4a0a,18,13]);
  }
  for(const [n,id] of [0x12f,0x12f,0x12f,0x138,0x138,0x130,0x130,null,null,null,null,null,null,0x131,0x132,0x133].entries()){
    enter(n);
    walk('U');
    if(id===null){
      assert.deepEqual(pos(),[0x4a0a,18,12]);
      continue;
    }
    assert.deepEqual(pos(),[0x4a0a,18,13]);
    walk('A');
    assert.deepEqual(events,[id]);
    assert.equal(ram[0xc2f6],id===0x12f?3:id===0x130?0x27:n);
    walk('AU');
    // 地図を出ずに再度話してから、上に進めるかを確認する。
    assert.deepEqual(events,id===0x130?[id]:[id,id===0x12f?0x138:id]);
    assert.deepEqual(pos(),[0x4a0a,18,id===0x130?12:13]);
    assert.deepEqual(transfers,[0x524]);
  }
  for(const item of [0x77,0x78,0x79]){
    enter(14);
    ram.set([item,1],0xc2b9);
    walk('UA');
    assert.deepEqual(events,[0x132]);
    if(item===0x78){
      assert.deepEqual(pos(),[0x4f3b,27,11]);
      assert.deepEqual(transfers,[0x524,0x54b]);
      walk('U');
      assert.deepEqual(events,[0x132,0x9f]);
      assert.deepEqual(transfers,[0x524,0x54b,0x5b0]);
      assert.deepEqual(pos(),[0x4a0a,18,13]);
    }else{
      assert.deepEqual(pos(),[0x4a0a,18,13]);
      assert.deepEqual(transfers,[0x524]);
    }
  }
  // Carry the item awarded at 0B:49C5 into the search at 0A:4813.
  enter(14);
  const before=ram.slice(),cpuBefore=call.save();
  ram[0xff88]=ram[0x2100]=11;
  ram.set([0xc5,0x49],0xffa2);
  call(0x710);
  assert.equal(ram[0xffa2]+256*ram[0xffa3],0x49c8);
  const pair=ram.slice(0xc2b9,0xc2bb);
  assert.deepEqual([...pair],[0x78,rom[0x33ef8]]);
  ram.set(before);
  call.restore(cpuBefore);
  ram.set(pair,0xc2b9);
  walk('UA');
  assert.deepEqual(pos(),[0x4f3b,27,11]);
  // Move the same pair to each of the five equipment lists and the bag.
  for(const member of [0,1]){
    for(let slot=0;slot<56;slot++){
      enter(14);
      ram[0xc2f6]|=member<<4;
      const address=slot<40?0xc20f+(slot>>3)*32+(slot%8)*2:0xc2b9+(slot-40)*2;
      ram.set(pair,address);
      walk('UA');
      const match=slot<32 || slot>=40 || member!==0;
      assert.deepEqual(transfers,match?[0x524,0x54b]:[0x524],address.toString(16));
    }
  }
});
