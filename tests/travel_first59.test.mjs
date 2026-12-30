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

test('秘宝21箱と会話38個の取得で最初の59個を構成する',local,async()=>{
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
  function place(row,opened){
    ram.set(rom.subarray(0x18000+row.pc,0x18000+row.pc+6),0xd000);
    ram[0xd006]=255;
    run(0x339a,[0,0,0xc6,0,0xd0,0]);
    assert.equal(ram[0xc600]&128,opened?128:0);
  }
  const expected=new Uint8Array(29);
  function gain(id){
    expected[0]++;
    expected[1+2*id]++;
    expected[2+2*id]=rom[0x33f80+id];
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),expected);
  }
  const map=address=>maps.find(m=>m.address===address);
  function boxes(address,ids,skip=[]){
    const rows=map(address).rows.filter(r=>r.type===10);
    assert.deepEqual(rows.map(r=>r.event),ids);
    for(const row of rows){
      if(skip.includes(row.event)) continue;
      place(row,false);
      run(0x3104,[10,row.event,0,0,0xc6,10]);
      gain(row.event);
      place(row,true);
    }
  }
  function event(address,type,id,ids,threshold,vehicle=0){
    const m=map(address);
    assert.ok([...m.entries,...m.rows].some(r=>r.type===type && (r.event??r.arg)===id));
    const n=expected[0];
    const state=new Uint8Array(32);
    state[0x13]=state[0x1f]=vehicle;
    const answers=id===0xcc?[0,n+1]:id===0x2b?[0,n+8]:threshold?[n]:Array(16).fill(0);
    const {steps,end}=dialogue(rom,scriptEntry(rom,type,id),state,answers);
    assert.equal(end,'finished',id.toString(16));
    assert.deepEqual(steps.filter(s=>s.op===26).map(s=>s.threshold),id===0xcc?[63,63,63]:threshold?[threshold]:[]);
    const items=[];
    for(const [i,s] of steps.entries()){
      if(s.op!==26 && s.events?.[0]?.type!==10) continue;
      ram[0xff88]=ram[0x2100]=s.bank;
      ram.set([s.pc&255,s.pc>>8],0xffa2);
      call(0x710);
      if(s.op===26){
        assert.equal(s.counter,expected[0]);
        assert.equal(ram[0xffa2]+256*ram[0xffa3],steps[i+1].pc);
      }else{
        items.push(ram[0xc71d]);
        gain(ram[0xc71d]);
      }
    }
    assert.deepEqual(items,ids);
  }
  const seven=[0,1,2,4,5,6,7];
  event(0x4800,0,1,[13]);
  boxes(0x4ada,[0,1,2]);
  event(0x4ada,0,0x18,[],4);
  boxes(0x4bd4,[3,4,5]);
  event(0x4bd4,0,0x19,[],7);
  event(0x4deb,1,0x4d,seven);
  event(0x4a0a,1,0x2e,[3],15);
  event(0x4c51,0,0x45,[],15);
  event(0x4e63,1,0x53,[6]);
  boxes(0x4f06,[0,7]);
  event(0x4e27,0,0x44,[],18);
  for(const [i,id] of [1,3,4,5,6,7,2].entries()) event(0x4f5a+i*18,0,0x1f+i,[id]);
  event(0x4e48,0,0x46,[],25);
  event(0x501b,0,0x27,[3]);
  boxes(0x5131,[4,7]);
  event(0x5131,0,0x56,[10]);
  event(0x51de,1,0x74,[6]);
  event(0x524a,1,0xec,[0,1,2]);
  boxes(0x52dc,[2,5,6]);
  event(0x5000,0,0x47,[],35);
  for(const [m,id,item] of [[0x5444,0x90,4],[0x5463,0x91,3],[0x547f,0x92,1],[0x54a2,0x94,0]])
    event(m,1,id,[item]);
  event(0x5321,0,0x48,[],39);
  event(0x54fe,1,0x98,[5,7]);
  event(0x5533,0,0x49,[],42);
  assert.deepEqual([...expected].filter((_,i)=>i%2),[5,5,5,5,5,5,5,5,0,0,1,0,0,1]);
  boxes(0x5834,[0,1,2,3,5,6]);
  event(0x5671,1,0xa5,[],48);
  const at48=ram.slice();
  for(const skip of [[],[4],[7],[4,7]]){
    ram.set(at48);
    expected.set(at48.subarray(0xc2d9,0xc2f6));
    boxes(0x5910,[4,7],skip);
    assert.equal(expected[0],50-skip.length);
    for(let i=0;i<skip.length;i++) event(0x55ba,1,0x9f,[0],51);
    const fourth=7-Number(skip.includes(4)), seventh=7-Number(skip.includes(7));
    const before=ram.slice();
    for(const early of [true,false]){
      ram.set(before);
      expected.set(before.subarray(0xc2d9,0xc2f6));
      if(early) event(0x55ba,1,0x9f,[0],51);
      event(0x55ba,0,0x2b,early?[...seven,9]:[...seven,9,0],59);
      assert.equal(expected[0],59);
      assert.deepEqual([...expected].filter((_,i)=>i%2),[8+skip.length,7,7,6,fourth,7,7,seventh,0,1,1,0,0,1]);
      event(0x559f,0,0x4a,[],59);
      const start=ram.slice();
      for(let v=1;v<=4;v++){
        ram.set(start);
        expected.set(start.subarray(0xc2d9,0xc2f6));
        event(0x5a5e,1,0xc9,v===1?[3]:[],null,v);
        event(0x5a89,1,0xca,v<=2?[1]:[],null,v);
        event(0x5ab7,1,0xcb,v<=3?[2]:[],null,v);
        event(0x5ae5,1,0xcc,[3,1,2,3].slice(0,v),null,v);
        assert.equal(expected[0],63);
        event(0x5c45,1,0xd4,[4,5,6,7]);
        assert.equal(expected[0],67);
        event(0x5fc9,0,0x84,[...seven,8]);
        assert.equal(expected[0],75);
        const counts=[...expected].filter((_,i)=>i%2);
        assert.deepEqual(counts,[9+skip.length,v===2?10:9,v===3?10:9,v===2||v===3?7:8,fourth+2,9,9,seventh+2,1,1,1,0,0,1]);
      }
    }
  }
});
