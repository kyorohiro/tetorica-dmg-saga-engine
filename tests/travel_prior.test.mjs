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
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {raceComparison} from '../docs/viewer/race.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

test('秘宝59・63・67個の門と戦闘後の取得命令を照合する',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if([0x1b66,0x3c93].includes(a)) return 0xc9; // 取得通知と再描画を省略
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram.set([0xcb,0,0xc9],0xc0e9);
  function execute(bank,pc){
    ram[0xff88]=ram[0x2100]=bank;
    ram.set([pc&255,pc>>8],0xffa2);
    call(0x710);
    return ram[0xffa2]+256*ram[0xffa3];
  }
  const gates=[[0x559f,0x4a,59],[0x594e,0x4b,63],[0x5b30,0x4c,67],[0x607e,0x4c,67]];
  for(const [address,id,min] of gates){
    const npc=maps.find(m=>m.address===address).rows.find(r=>r.type===0 && r.event===id);
    assert.deepEqual(npc.condition,{id:16,min:0,max:0});
    const entry=scriptEntry(rom,0,id);
    for(let n=0;n<256;n++){
      ram[0xc2d9]=n;
      const {steps}=dialogue(rom,entry,new Uint8Array(32),[n]);
      assert.equal(steps[0].threshold,min);
      assert.equal(execute(entry.bank,entry.pc),steps[1].pc);
      const offset=(entry.bank-1)*0x4000+steps[1].pc;
      assert.deepEqual([...rom.subarray(offset,offset+3)],n<min?[25,1,0x37]:[25,0,0x2f]);    }
  }
  ram[0xc2d9]=59;
  // 会話開始条件は個別に指定。秘宝だけは前の取得結果を引き継ぐ。
  for(const [address,type,id,battle,items,total] of [
    [0x5a5e,1,0xc9,6,[3],60],
    [0x5a89,1,0xca,0x86,[1],61],
    [0x5ab7,1,0xcb,7,[2],62],
    [0x5ae5,1,0xcc,0x87,[3],63],
    [0x5c45,1,0xd4,0x84,[4,5,6,7],67],
    [0x5fc9,0,0x84,2,[0,1,2,4,5,6,7,8],75]
  ]){
    const map=maps.find(m=>m.address===address);
    assert.ok([...map.entries,...map.rows].some(r=>r.type===type && (r.event??r.arg)===id));
    const state=new Uint8Array(32);
    if(id>=0xc9 && id<=0xcc) state[31]=1;
    // CCの最初の比較は先頭の1個を取得した後。84の最初の比較対象はC2A1。
    const answers=type===0?[0,0]:id===0xcc?[0,ram[0xc2d9]+1]:[0];
    const {steps,end}=dialogue(rom,scriptEntry(rom,type,id),state,answers);
    assert.equal(end,'finished');
    assert.deepEqual(steps.filter(s=>s.op===9).map(s=>s.encounter),[battle]);
    const acquired=[];
    for(const [i,s] of steps.entries()){
      if(s.op===0x1a){
        assert.equal(s.counter,ram[0xc2d9]);
        assert.equal(execute(s.bank,s.pc),steps[i+1].pc);
      }
      if(s.events?.[0]?.type!==10) continue;
      assert.equal(execute(s.bank,s.pc),s.pc+3);
      acquired.push(ram[0xc71d]);
    }
    assert.deepEqual(acquired,items);
    assert.equal(ram[0xc2d9],total);
  }

  // Four checkpoint flags × four mounts. Execute the award and branch PCs independently.
  for(let mask=0;mask<16;mask++){
    const state=new Uint8Array(32);
    for(let i=0;i<4;i++) if(mask&(1<<i)) state[0x14+i]=2;
    const rows=raceComparison(rom,maps,state);
    assert.equal(rows.length,4);
    for(const {vehicle,rewards,total} of rows){
      ram.fill(0,0xc2da,0xc2f6);
      ram[0xc2d9]=59;
      const expected=[[],[],[],[]];
      function grant(i,pc){
        assert.equal(execute(10,pc),pc+3);
        expected[i].push(ram[0xc71d]);
      }
      for(let i=vehicle-1;i<4;i++){
        if(mask&(1<<i)) continue;
        grant(i,[0x65d5,0x65fd,0x6625,0x6646][i]);
        if(i===3) for(const pc of [0x6649,0x664f,0x6655]){
          const next=execute(10,pc);
          if(next===pc+2) grant(i,next);
          else assert.equal(next,pc+6);
        }
      }
      assert.deepEqual(rewards,expected);
      assert.equal(total,ram[0xc2d9]);
      if(!(mask&8)) assert.equal(total,63);
      else assert.ok(total<63);
    }
  }
});
