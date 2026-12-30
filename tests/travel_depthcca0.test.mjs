import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory,evaluate} from '../docs/viewer/maps.mjs';

import {scriptEntry} from '../docs/viewer/movement.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

// Same branch inputs as the 05:D7 survey in dialogue.test.mjs.
test('会話プレビューで命令19・16・47の退避量を集計', {skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const counts={},rootsAtPeak=new Set();
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  for(let n=0;n<16;n++){
    const state=new Uint8Array(32);
    state[6]=n;
    for(const m of maps){
      const roots=[...evaluate(m.rows,state,[]).filter(row=>row.slot),...m.entries];
      for(const row of roots){
        const entry=scriptEntry(rom,row.type,row.event??row.arg);
        if(entry.kind!=='script') continue;
        const paths=[[]];
        while(paths.length){
          const answers=paths.pop();
          assert.ok(answers.length<32);
          const {steps,end}=dialogue(rom,entry,state,answers);
          const last=steps.at(-1);
          if(end==='creation'){
            assert.deepEqual([m.address,last.bank,last.pc],[0x4800,11,0x4695]);
            paths.push([...answers,0]);
            continue;
          }
          if(end==='selection'){
            paths.push([...answers,0],[...answers,255]);
            continue;
          }
          if(end==='choice'||end==='search'||end==='battle'||end==='counter'){
            const t=last.threshold;
            const options=end==='battle'?[0]:end!=='counter'?[0,1]:
              last.op===0x44?[t,t^1]:[t-1,t];
            for(const value of options) paths.push([...answers,value]);
            continue;
          }
          assert.equal(end,'finished');
          const frames=[];
          let depth=1,peak=4;
          for(const s of steps){
            // 4B saves the cursor on SP, but still has a resume step.
            if(s.op===0x4b) frames.push(0);
            if(s.op===0x19&&(s.type<4||s.notification)){
              frames.push(1);
              depth++;
            }
            if(s.resume) depth-=frames.pop();
            assert.ok(depth>=1);
            peak=Math.max(peak,4*depth+([0x16,0x47].includes(s.op)?11:0));
          }
          assert.equal(frames.length,0);
          assert.equal(depth,1);
          counts[peak]=(counts[peak]??0)+1;
          if(peak===19) rootsAtPeak.add(row.type*256+(row.event??row.arg));
        }
      }
    }
  }
  assert.deepEqual(counts,{4:4052,8:2382,12:448,15:898,19:300});
  assert.deepEqual(rootsAtPeak,new Set([8,0x122]));
});

test('SM83 二択から選曲窓までの退避と復帰',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const skip=new Set([0x26a, // 初期化はC779〜C77Aの設定まで
    0xa4,0x10,0x18,0x1a9,0x1ad,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);

  for(const root of [0x122,8]) for(let row=-1;row<17;row++){
    const ram=new Uint8Array(65536);
    const pointer=()=>ram[0xc779]+256*ram[0xc77a];
    const keys=row<0?[1,2]:[1,...Array(row).fill(16),1];
    const base=0xcca0,active=[],writes=[],trace=[];
    const cursor=()=>Array.from(ram.slice(0xffa0,0xffa4));
    const window=()=>[...cursor(),...ram.slice(0xc77e,0xc785)];
    function check(){
      assert.equal(pointer(),base+active.length);
      assert.deepEqual(Array.from(ram.slice(base,pointer())),active);
      trace.push([ram[0xc77d],active.length]);
    }
    const stop=Error('選曲後のイベントに入る前');
    const cut=root===8 && row===7;
    const call=createCpu(a=>{
      if(cut && a===0x710 && ram[0x2100]===11 && ram[0xffa2]===0x3b && ram[0xffa3]===0x47) throw stop;
      if(skip.has(a))return 0xc9;
      if(a===0x1a7)return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(a===0x86a || a===0x14fc){
        check();
        active.push(...(a===0x86a?cursor():window()));
      }
      if(a===0x1517) check();
      if(a===0x1550 || a===0x8b9){
        const restored=a===0x1550?window():cursor();
        assert.deepEqual(restored,active.splice(-restored.length));
        check();
      }
      return a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    },(a,v)=>{
      assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
      if(a>=base && a<0xcd00) writes.push(a-base);
      ram[a]=v;
    },bootSP,0,0);
    call(0x262);
    ram[0xffa1]=ram[0xff88]=ram[0x2100]=7;
    const state=call.save();
    state.registers.set([root>>8,root&255],2);
    call.restore(state);
    if(cut) assert.throws(()=>call(0x819),e=>e===stop);
    else call(0x819);
    assert.equal(ram[0xffb0],row<0?0:rom[0x3faee+row]);
    assert.deepEqual(keys,[]);
    const range=(start,n)=>Array.from({length:n},(_,i)=>start+i);
    assert.deepEqual(writes,[...range(0,4),...range(4,11),...range(4,4),...range(8,11)]);
    assert.deepEqual(trace,[[0,0],[1,4],[1,15],[1,4],[1,4],[2,8],[2,19],[2,8],[1,4],
      ...(cut?[]:[[0,0]])]);
    assert.equal(pointer(),base+(cut?4:0));
  }
});
