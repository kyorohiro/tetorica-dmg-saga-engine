import {bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 会話00:08の二択と選曲でC779の初期値と仮のC800を比較',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const skip=new Set([0x26a, // 初期化はC779〜C77Aの設定まで
    0xa4,0x10,0x18,0x1a9,0x1ad,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  for(const direct of [false,true]) for(const base of [0xcca0,0xc800]){
    const ram=new Uint8Array(65536);
    const pointer=()=>ram[0xc779]+256*ram[0xc77a];
    const cursor=()=>Array.from(ram.slice(0xffa0,0xffa4));
    const keys=[...Array(7).fill(16),1];
    if(!direct)keys.unshift(1);
    const stop=Error('復帰直後');
    const saved=[],restored=[],fills=[];
    const call=createCpu(a=>{
      if(skip.has(a))return 0xc9;
      if(a===0x1a7)return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(a===0x1517){
        const slot=pointer()-11;
        assert.equal(slot,base+4*ram[0xc77d]);
        saved.push(Array.from(ram.slice(slot,slot+4)));
      }
      if(a===0x97e){
        assert.ok(ram.subarray(0xc800,0xcb00).every(v=>v===255));
        const slot=pointer()-11;
        assert.deepEqual(Array.from(ram.slice(slot,slot+4)),base===0xcca0?saved.at(-1):[255,255,255,255]);
        fills.push(saved.length);
      }
      if(a===0x154c){
        restored.push(cursor());
        if(base===0xc800)throw stop; // 壊れた読み取り位置で続行しない
      }
      if(a===0x8b9 && !direct)throw stop;
      return a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    },(a,v)=>{
      assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
      ram[a]=v;
    },bootSP,0,0);
    call(0x262);
    assert.equal(pointer(),0xcca0);
    if(base===0xc800)ram.set([0,0xc8],0xc779);
    ram[0xff88]=ram[0x2100]=11;
    if(direct){
      // 二択を飛ばして0B:4738の命令19だけを実行。
      ram.set([1,11,0x38,0x47],0xffa0);
      if(base===0xc800)assert.throws(()=>call(0x70c),e=>e===stop);
      else call(0x70c);
    }else{
      const state=call.save();
      state.registers.set([0,8],2); // DE = 00:08
      call.restore(state);
      assert.throws(()=>call(0x819),e=>e===stop);
    }
    const choice=[1,11,0x38,0x47],menu=[1,11,0x87,0x47];
    const brokenChoice=!direct && base===0xc800;
    assert.deepEqual(saved,direct?[menu]:brokenChoice?[choice]:[choice,menu]);
    assert.deepEqual(fills,saved.map((_,i)=>i+1));
    assert.deepEqual(restored,base===0xcca0?saved:
      [brokenChoice?[0xf8,0xf8,0xf9,0xfa]:[0xf8,0xf8,0xf8,0xf8]]);
    if(brokenChoice){
      assert.equal(keys.length,8);
      continue;
    }
    assert.deepEqual(keys,[]);
    if(base===0xc800){
      assert.deepEqual(Array.from(ram.slice(base,base+4)),[0xf7,0xf8,0xf8,0xf8]);
      continue;
    }
    assert.equal(ram[0xffb0],9);
    assert.equal(pointer(),base+(direct?0:4));
    assert.deepEqual(cursor(),[1,11,0x3b,0x47]);
  }
});
