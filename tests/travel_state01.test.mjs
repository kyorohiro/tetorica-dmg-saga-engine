import {bootSP} from './sm83_stack.mjs';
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
