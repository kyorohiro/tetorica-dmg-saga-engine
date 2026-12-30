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
const local={skip:!existsSync(file)?'通常版ROMが必要':!existsSync(cpu)?'TETORICA_SM83を指定':false};

test('秘宝の個数と攻撃のダメージ',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const speed=[],magic=[],slots=[];
  let damaged=false;
  const call=createCpu(a=>{
    // 演出とメッセージの呼び出しを省く。
    if(a===0x1e0 || (ram[0x2100]===12 && a===0x20)) return 0xc9;
    if(a===0x694e && ram[0x2100]===12) damaged=true;
    if(a===0xc2dc || a===0xc2de) slots.push(a);
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xcfab) speed.push(v);
    if(a===0xcfac) magic.push(v);
    ram[a]=v;
  },bootSP,0,0);
  const word=a=>ram[a]+256*ram[a+1];
  function attack(id,n,stat,seed,threshold,damage){
    const item=id===1?0x0f:0x12;
    speed.length=magic.length=slots.length=0;
    damaged=false;
    ram.fill(0);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff88]=ram[0x2100]=12;
    ram[0xff8b]=1;
    ram[0xc0a6]=seed;
    ram[0xc2da+2*id]=16+n;
    for(const base of [0xd000,0xd500]){
      ram[base]=ram[base+1]=1;
      ram.set([231,3,20,20,20,10],base+12);
      ram.fill(255,base+18,base+45);
      ram.set([0,231,3],base+64);
    }
    ram[0xd00e+id]=stat;
    ram[0xd50a]=1;
    ram[0xd50f]=60;
    ram.set([id,1,rom[0x33f80+id]],0xd02a);
    ram.set([item,0,20],0xd012);
    ram.set([item,0,5,0],0xd043);
    ram.set([0,0,255],0xd803);
    // 行動列の先頭で戦闘スクリプト05を起動。
    const state=call.save();
    state.registers.set([0x52,0x32],2);
    call.restore(state);
    call(0x4000);
    const next=(seed+1)&255;
    const hit=rom[0x3c000+next]%101<=threshold;
    assert.equal(ram[0xc0a6],next);
    assert.equal(ram[0xcfb3],threshold);
    assert.equal(damaged,hit);
    const bonus=5+n;
    assert.deepEqual(speed,id===1?[stat,(stat+bonus)&255,(stat+2*bonus)&255]:[20]);
    assert.deepEqual(magic,id===2 && hit?[stat,(stat+bonus)&255]:[]);
    assert.deepEqual(slots,id===1?[0xc2dc,0xc2dc]:hit?[0xc2de]:[]);
    assert.equal(word(0xcf74),hit?damage:0);
    assert.equal(word(0xd541),hit?Math.max(0,999-damage):999);
    assert.equal(ram[0xd00e+id],stat);
    return Number(damaged);
  }
  for(const [id,n,threshold,damage,total] of [
    [1,9,73,319,202],[1,10,77,327,210],
    [2,9,17,209,54],[2,10,17,210,54]
  ]){
    let hits=0;
    for(let seed=0;seed<256;seed++) hits+=attack(id,n,20,seed,threshold,damage);
    assert.equal(hits,total);
  }
  // 次の乱数が1となる位置。99付近と8ビットの境界を比較する。
  assert.equal(rom[0x3c000+212],1);
  for(const [id,stat,n,threshold,damage] of [
    [1,99,9,97,891],[1,99,10,97,903],
    [2,99,9,17,744],[2,99,10,17,749],
    [1,225,10,97,1915],[1,226,9,97,1908],[1,226,10,0,0],
    [2,240,10,17,1710],[2,241,9,17,1710],[2,241,10,17,0]
  ]) attack(id,n,stat,211,threshold,damage);
});
