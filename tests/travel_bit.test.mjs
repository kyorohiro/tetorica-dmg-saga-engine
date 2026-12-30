import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory,dialogueBitOffset} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('会話ビット3Aによる一覧と再読の変化',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570,
    0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,
    0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  assert.equal(maps.length,212);
  assert.equal(dialogueBitOffset+0x3a,0xf2);
  assert.ok(maps.every(m=>m.rows.every(row=>row.condition.bit!==0xf2)));

  // 到着後の入力と、メニューの各処理を同じビット列で比較する。
  for(const initial of [0,4,0x80,0x81,0xfb]){
    const r=new Uint8Array(65536), trace=[];
    const word=a=>r[a]+256*r[a+1];
    const call=createCpu(a=>{
      if(skip.has(a) || (a===0x5ad8 && r[0x2100]===1)) return 0xc9;
      if(a===0x710) trace.push([r[0x2100],word(0xffa2)]);
      return a<0x4000?rom[a]:a<0x8000?rom[(r[0x2100]-1)*0x4000+a]:r[a];
    },(a,v)=>{
      assert.ok(a===0x2100 || a>=0xc000 || (a>=0x9800 && a<0xa000));
      r[a]=v;
    },bootSP,0,0);
    r[0x2100]=r[0xff88]=7;
    r.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(r);
    r[0xc2f6]=0xa0;
    r[0xc2fc]=3<<4;
    r[0xc2fd]=0xf3;
    r[0xc302]=0xd0;
    r[0xc303]=0xa0;
    r.set([0xf9,0x5f],0xc2a5);
    r.set([0x8c,0],0xc442);
    call(0x391d);
    assert.equal(word(0xc2a5),0x60a8);
    assert.equal(r[0xc303],0xa1);
    r[0xc324]=initial;
    function inspect(bits){
      // 命令41の引数03。空の一覧にこのグループだけを追加する。
      r[0x2100]=r[0xff88]=11;
      r.set([0xf7,0x7b],0xffa2);
      r[0xc7da]=0;
      r[0xc71d]=0xff;
      skip.add(0x1562);
      call(0x116c);
      skip.delete(0x1562);
      assert.equal(r[0xc7da],bits?1:0);
      assert.equal(r[0xc71d],bits?3:0xff);
      r[0xc7d9]=3;
      if(bits){
        // 選択可能なグループだけで走査し、表示の直前で戻す。
        r[0x2100]=r[0xff88]=1;
        call(0x5ac2);
        const items=Array.from({length:8},(_,i)=>i+8).filter(i=>bits&(1<<(i-8)));
        for(const item of items){
          assert.equal(r[0xc7f2],item);
          call(0x5af8);
        }
        assert.equal(r[0xc7f2],items[0]);
        for(const item of items.reverse()){
          call(0x5b0e);
          assert.equal(r[0xc7f2],item);
        }
      }
      r[0x2100]=r[0xff88]=11;
      r[0xc7f2]=10;
      trace.length=0;
      call(0x119d);
      assert.deepEqual(trace[0],bits&4?[15,0x46d8]:undefined);
      assert.equal(r[0xc324],bits);
    }
    const saved=r.slice(), before=call.save();
    inspect(initial);
    r.set(saved);
    call.restore(before);
    for(let i=0;i<2;i++){
      for(const key of [0,2]){
        r[0xff89]=key;
        call(0x3039);
      }
      assert.equal(r[0xc324],initial|4);
      const after=r.slice(), registers=call.save();
      inspect(initial|4);
      r.set(after);
      call.restore(registers);
    }
    // 命令40の単体比較。4Bの引数位置を借りて3Aだけを消す。
    r[0x2100]=r[0xff88]=10;
    r.set([0x94,0x7f],0xffa2);
    call(0x0b74);
    assert.equal(r[0xc324],initial&~4);
    inspect(initial&~4);
  }
});
