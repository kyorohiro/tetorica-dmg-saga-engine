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

test('状態04を引き継ぎ、01:ECから52DCの33個目を経て01:74で42個目を取得する',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if([0x367b,0x1b66,0x3c93].includes(a)) return 0xc9; // 描画・取得通知・待機を省く
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram.set([0xcb,0,0xc9],0xc0e9);
  ram[0xff88]=ram[0x2100]=11;
  function run(pc,regs){
    const s=call.save();
    s.registers.set(regs);
    call.restore(s);
    call(pc);
  }
  const state=i=>(ram[0xc2f6+(i>>1)]>>(i%2?0:4))&15;
  const expected=new Uint8Array(29);
  function gain(id){
    expected[0]++;
    expected[1+2*id]++;
    expected[2+2*id]=rom[0x33f80+id];
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),expected);
  }
  // Rebuild the map's entire object list against current progress and chest flags.
  function visible(address,key){
    const m=maps.find(m=>m.address===address);
    if(m.entries.some(e=>e.type*256+e.arg===key)) return true;
    const pc=m.rows[0].pc;
    ram[0x2100]=ram[0xff88]=7;
    run(0x339a,[0,0,0xc6,0,pc>>8,pc&255]);
    for(let p=0xc600;p<0xc700;p+=16){
      if(!(ram[p]&128) && ram[p+10]*256+ram[p+9]===key) return p;
    }
    return false;
  }
  function boxes(address,ids){
    for(const id of ids){
      const p=visible(address,0xa00+id);
      assert.ok(p>=0xc600);
      run(0x3104,[10,id,0,0,p>>8,(p&255)+10]);
      gain(id);
      assert.equal(visible(address,0xa00+id),false);
    }
  }
  function event(address,key,ids=[],threshold){
    assert.ok(visible(address,key),key.toString(16));
    const values=Uint8Array.from({length:32},(_,i)=>state(i));
    const answers=threshold?[expected[0]]:Array(16).fill(0);
    const {steps,end}=dialogue(rom,scriptEntry(rom,key>>8,key&255),values,answers);
    assert.equal(end,'finished',key.toString(16));
    assert.deepEqual(steps.filter(s=>s.op===26).map(s=>s.threshold),threshold?[threshold]:[]);
    const items=[];
    for(const [i,s] of steps.entries()){
      const relic=s.events?.[0]?.type===10;
      if(!relic && s.op!==26 && s.id==null && s.bit==null) continue;
      ram[0xff88]=ram[0x2100]=s.bank;
      ram.set([s.pc&255,s.pc>>8],0xffa2);
      if(s.id!=null) assert.equal(state(s.id),s.value);
      if(relic || s.op===26) call(0x710);
      else {
        assert.ok([0x12,0x13,0x14,0x15,0x18,0x40,0x4b].includes(s.op));
        ram.set([(s.pc+1)&255,(s.pc+1)>>8],0xffa2);
        call(rom.readUInt16LE(0x13d7+2*(s.op===0x4b?0x18:s.op)));
      }
      if(s.after!=null) assert.equal(state(s.id),s.after);
      if(s.op===26 && key>=0x47 && key<=0x49)
        assert.equal(ram[0xffa2]+256*ram[0xffa3],s.pc+(expected[0]>=threshold?6:2));
      if(s.op===26 || s.op===0x15)
        assert.equal(ram[0xffa2]+256*ram[0xffa3],steps[i+1].pc);
      if(relic){
        items.push(ram[0xc71d]);
        gain(ram[0xc71d]);
      }
    }
    assert.deepEqual(items,ids);
  }
  event(0x4800,1,[13]);
  boxes(0x4ada,[0,1,2]);
  event(0x4ada,0x18,[],4);
  boxes(0x4bd4,[3,4,5]);
  event(0x4bd4,0x19,[],7);
  event(0x4deb,0x14d,[0,1,2,4,5,6,7]);
  event(0x4a0a,0x12e,[3],15);
  event(0x4c51,0x45,[],15);
  event(0x4e63,0x153,[6]);
  boxes(0x4f06,[0,7]);
  event(0x4e27,0x44,[],18);
  for(const [i,id] of [1,3,4,5,6,7,2].entries()) event(0x4f5a+i*18,0x1f+i,[id]);
  event(0x4e48,0x46,[],25);
  event(0x501b,0x27,[3]);
  boxes(0x5131,[4,7]);
  event(0x5131,0x56,[10]);
  assert.equal(state(4),1);
  assert.equal(visible(0x51de,0x174),false);
  const saved=ram.slice(),regs=call.save();
  for(const recruit of [false,true]){
    ram.set(saved);
    call.restore(regs);
    expected.set(saved.subarray(0xc2d9,0xc2f6));
    if(recruit) event(0x524a,0x176);
    assert.equal(state(4),recruit?2:1);
    event(0x524a,0x1ec,[0,1,2]);
    assert.deepEqual([state(4),expected[0]],[recruit?5:4,32]);
    assert.equal(visible(0x524a,0x1ec),false);
    assert.equal(visible(0x51de,0x174),false);
    boxes(0x52dc,[2,5,6]);
    assert.equal(expected[0],35);
    event(0x5000,0x47,[],35);
    event(0x53ac,0x29);
    event(0x541f,0x186);
    assert.equal(state(4),6);
    assert.equal(visible(0x51de,0x174),false);
    event(0x54a2,0x194,[0]);
    event(0x547f,0x193);
    event(0x547f,0x192,[1]);
    event(0x5463,0x191,[3]);
    event(0x5444,0x190,[4]);
    assert.equal(expected[0],39);
    event(0x5321,0x48,[],39);
    event(0x54fe,9,[5,7]);
    assert.deepEqual([state(4),state(7),expected[0]],[7,6,41]);
    event(0x5533,0x49,[],42);
    event(0x51de,0x174,[6]);
    assert.deepEqual([state(7),expected[0]],[7,42]);
    event(0x51de,0x174);
    event(0x5533,0x49,[],42);
    assert.deepEqual([...expected].filter((_,i)=>i%2),[5,5,5,5,5,5,5,5,0,0,1,0,0,1]);
  }
});
