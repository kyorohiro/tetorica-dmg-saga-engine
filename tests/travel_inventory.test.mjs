import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'通常版ROMが必要':!existsSync(cpu)?'TETORICA_SM83を指定':false};

test('00:85の秘宝消去後も開封済みの箱は復活せず、未開封の箱から再取得できる',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows).filter(r=>r.type===10);
  assert.equal(rows.length,22);
  const last=rows.pop();
  assert.deepEqual([last.pc,last.event,last.condition.bit],[0x616d,11,38]);
  const ram=new Uint8Array(65536);
  const writes=[];
  const call=createCpu(a=>{
    if([0x367b,0x1b66,0x3c93].includes(a)) return 0xc9; // 描画・取得通知・待機を省く
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a>=0xc200 && a<0xc326) writes.push([a,v]);
    ram[a]=v;
  },bootSP,0,0);
  ram.set([0xcb,0,0xc9],0xc0e9);
  ram[0xff88]=ram[0x2100]=11;
  ram.fill(0x42,0xc2b9,0xc2d9);
  ram[0xc2f6]=0xb0;
  function run(pc,regs){
    const s=call.save();
    s.registers.set(regs);
    call.restore(s);
    call(pc);
  }
  function place(row,opened){
    ram.set(rom.subarray(0x18000+row.pc,0x18000+row.pc+6),0xd000);
    ram[0xd006]=255;
    run(0x339a,[0,0,0xc6,0,0xd0,0]);
    assert.equal(ram[0xc600]&128,opened?128:0);
  }
  const expected=new Uint8Array(29);
  function gain(id,box){
    if(box) run(0x3104,[10,id,0,0,0xc6,10]);
    else run(0x3f4e,[0,id]);
    expected[0]++;
    expected[1+2*id]++;
    expected[2+2*id]=rom[0x33f80+id];
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),expected);
  }
  for(const row of rows){
    place(row,false);
    gain(row.event,true);
  }
  // 14枠をすべて使用し、合計を南入口の試験と同じ67にする。
  for(let i=0;i<46;i++) gain(i%14,false);
  assert.equal(ram[0xc2d9],67);
  const flags=ram.slice(0xc306,0xc326);
  function reset(){
    ram.set([0xc3,0x61],0xffa2);
    writes.length=0;
    call(0x710);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],0x61c6);
    assert.deepEqual(writes,[...Array.from({length:28},(_,i)=>[0xc2da+i,0]),[0xc2d9,0]]);
    expected.fill(0);
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),expected);
    assert.deepEqual(ram.slice(0xc306,0xc326),flags);
  }
  reset();
  for(const row of rows) place(row,true);
  place(last,false);
  gain(last.event,true);
  flags[4]|=0x40;
  assert.deepEqual(ram.slice(0xc306,0xc326),flags);
  place(last,true);
  reset();
  place(last,true);
});

test('F0:18 combines slot counts with masks but always writes total 78',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if(a===0x3c93) return 0xc9; // omit refresh
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  for(let seed=0;seed<256;seed++){
    ram[0xff88]=ram[0x2100]=11;
    ram.set([0x36,0x65],0xffa2);
    ram.fill(seed,0xc2d9,0xc2f6);
    call(0x710);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],0x6539);
    assert.equal(ram[0xc2d9],78);
    for(let n=0;n<14;n++){
      assert.equal(ram[0xc2da+2*n],seed|(n<8?9:1));
      assert.equal(ram[0xc2db+2*n],rom[0x33f80+n]);
    }
  }
});
