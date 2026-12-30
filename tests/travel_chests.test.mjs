import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 で秘宝の箱と01:9Fの再入力を確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let skipDialogue=false;
  const display=new Set([0x1b66,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);

  const call=createCpu(a=>{
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);

    if(a===0x367b || skip.has(a) || a===0x28a1 || (skipDialogue && display.has(a))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const boxes=maps.flatMap(m=>m.rows.filter(r=>r.type===10).map(row=>({...row,map:m.address})));
  assert.deepEqual([...new Set(boxes.map(b=>b.map))],[0x4ada,0x4bd4,0x4f06,0x5131,0x52dc,0x5834,0x5910,0x615a]);
  assert.deepEqual(boxes.map(b=>b.condition.bit),[11,12,13,14,15,16,17,18,19,20,22,23,24,30,31,32,33,34,35,36,37,38]);
  const total=()=>ram[0xc2d9];
  function command(bank,pc){
    ram[0xff88]=ram[0x2100]=bank;
    ram.set([pc&255,pc>>8],0xffa2);
    call(0x710);
    return ram[0xffa2]+256*ram[0xffa3];
  }
  function collect(code,answers=Array(16).fill(0)){
    const state=new Uint8Array(32);
    state[8]=ram[0xc2fa]>>4;
    const {steps,end}=dialogue(rom,scriptEntry(rom,code>>8,code&255),state,answers);
    assert.equal(end,'finished');
    for(const [i,s] of steps.entries()){
      if(s.op===26){
        assert.equal(s.counter,total());
        assert.equal(command(s.bank,s.pc),steps[i+1].pc);
      }else if(s.events?.[0]?.type===10){
        assert.equal(command(s.bank,s.pc),s.pc+3);
        assert.equal(ram[0xc71d],s.event);
      }
    }
  }
  function openBox(row){
    function run(pc,registers){
      const state=call.save();
      state.registers.set(registers);
      call.restore(state);
      call(pc);
    }
    const n=total();
    ram.set(rom.subarray(0x18000+row.pc,0x18000+row.pc+6),0xd000);
    ram[0xd006]=255;
    run(0x339a,[0,0,0xc6,0,0xd0,0]);
    assert.equal(ram[0xc600]&128,0);
    run(0x3104,[10,row.event,0,0,0xc6,10]);
    assert.equal(total(),n+1);
  }
  function prepare(omit){
    ram.fill(0);
    call.restore(initial);
    skipDialogue=true;
    ram[0xff88]=ram[0x2100]=11;
    ram.set([0xcb,0,0xc9],0xc0e9);
    const group=(start,end)=>boxes.slice(start,end).forEach(b=>{if(b!==omit) openBox(b);});
    collect(1);
    group(0,6);
    collect(0x14d);
    collect(0x12e,[total()]);
    collect(0x153);
    group(6,8);
    for(let id=0x1f;id<=0x25;id++) collect(id);
    collect(0x27);
    group(8,10);
    for(const id of [0x56,0x174,0x1ec]) collect(id);
    group(10,13);
    for(const id of [0x190,0x191,0x192,0x194,0x198]) collect(id);
    group(13,19);
    assert.equal(total(),omit?47:48);
    assert.equal(command(10,0x6006),omit?0x6008:0x600c);
  }
  for(const omitted of boxes.slice(0,19)) prepare(omitted);
  const rows=maps.find(m=>m.address===0x55ba).rows;
  for(const j of [7,8,9]) for(const mask of [0,1,2,3]) for(const talks of [0,1,4]){
    if(j===9 && talks!==4) continue;
    const active=rows.filter(r=>r.condition.id===8 && r.condition.min<=j && j<=r.condition.max);
    assert.equal(active.some(r=>r.type===0 && r.event===0x2b),j!==9);
    assert.equal(active.filter(r=>r.type===1 && r.event===0x9f).length,1);
    prepare(null);
    for(let i=0;i<2;i++) if(mask&(1<<i)) openBox(boxes[19+i]);
    const count=total(),power=ram[0xc2da];
    assert.equal(power,6);
    events.length=0;
    skipDialogue=false;
    ram[0xff88]=ram[0x2100]=7;
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fa]=j<<4;
    ram.set([0x5a,6],0xc442);
    // メモリー上の転送先だけを相手の南隣に変更する。
    const y=j===7?20:15;
    rom.set([12+64,y],0x1c400+4*0x5a+2);
    call(0x391d);
    skipDialogue=true;
    for(let n=1;n<=talks;n++){
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      call(0x1a43);
      assert.deepEqual([map(),...position(),ram[0xc2fa]>>4],[0x55ba,12,y,j]);
      assert.equal(total(),Math.min(count+n,51));
      assert.equal(ram[0xc2da],power+total()-count);
    }
    assert.deepEqual(events,Array(talks).fill(0x19f));
    if(j===9) continue;
    const beforeBattle=total();
    collect(0x2b,[0,beforeBattle+8]);
    const expected=Math.min(59,beforeBattle+9);
    assert.equal(total(),expected);
    assert.equal(command(11,0x544c),expected===59?0x5452:0x544e);
    if(talks!==4) continue;
    assert.equal(total(),59);
    assert.equal(ram[0xc2da],58-count);
    assert.equal(ram[0xc2da+2*4],6+(mask&1));
    assert.equal(ram[0xc2da+2*7],6+(mask>>1));
  }
});
