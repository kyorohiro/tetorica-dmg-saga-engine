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

test('秘宝01と武器ごとのすばやさ補正',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const speed=[],slots=[];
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
    ram[a]=v;
  },bootSP,0,0);
  const word=a=>ram[a]+256*ram[a+1];
  function attack(item,n,seed,other=0){
    const id=1;
    speed.length=slots.length=0;
    damaged=false;
    ram.fill(0);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff88]=ram[0x2100]=12;
    ram[0xff8b]=1;
    ram[0xc0a6]=seed;
    ram[0xc0a5]=other;
    ram[0xc2da+2*id]=16+n;
    for(const base of [0xd000,0xd500]){
      ram[base]=ram[base+1]=1;
      ram.set([231,3,20,20,20,10],base+12);
      ram.fill(255,base+18,base+45);
      ram.set([0,231,3],base+64);
    }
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
    const skip=[0x13,0x22,0x6b].includes(item);
    assert.deepEqual(speed,skip?[]:[20,25+n,30+2*n]);
    assert.deepEqual(slots,skip?[]:[0xc2dc,0xc2dc]);
    assert.equal(ram[0xcfb3],skip?0:threshold(n));
    const damage=word(0xcf74);
    assert.equal(word(0xd541),Math.max(0,999-damage));
    return [damage,damaged,(ram[0xc0a5]-other)&255,(ram[0xc0a6]-seed)&255];
  }
  const threshold=n=>n===9?73:77;
  const random=i=>rom[0x3c000+(i&255)];
  const fixed=new Map([
    [0,82],[1,102],[2,122],[3,142],[4,162],[5,182],[6,222],[7,222],[8,242],[9,262],
    [10,202],[11,202],[12,202],[13,242],[14,202],[0x12,132],[0x21,162],[0x48,102],
    [0x49,162],[0x66,82],[0x6a,262],[0x6d,122],[0x6e,202]
  ]);
  // C0A5を0に固定し、C0A6を命中・個数で分岐・空振りの3位置に置く。
  const split=(rom.subarray(0x3c000,0x3c100).indexOf(74)-1)&255;
  for(const n of [9,10]) for(const seed of [211,split,0]){
    const hit=random(seed+1)%101<=threshold(n);
    for(const [item,damage] of fixed){
      const whip=item===0x48 || item===0x49;
      assert.deepEqual(attack(item,n,seed),[hit?damage:0,hit,Number(hit),hit && whip?2:1]);
    }
    for(const [item,damage] of [[0x13,1036],[0x22,1038],[0x6b,1038]]){
      assert.deepEqual(attack(item,n,seed),[damage,true,1,0]);
    }
  }
  // 0E系はすばやさに武器の係数を掛ける。命中を固定し、威力の乱数を一巡する。
  for(const item of [0x0f,0x10,0x11,0x6c]){
    const power=rom[0x32f84+8*item];
    for(const n of [9,10]){
      const agility=30+2*n;
      for(let i=0;i<256;i++){
        const damage=agility*power-50+random(i+1)%(agility+1);
        assert.deepEqual(attack(item,n,211,i),[damage,true,1,1]);
      }
      for(const seed of [split,0]){
        const hit=random(seed+1)%101<=threshold(n);
        assert.equal(attack(item,n,seed)[1],hit);
      }
    }
  }
  // 残り20回の体術。C0A6は動かず、C0A5が2進む。
  for(const [index,base] of [230,300,370,440,535,670].entries()){
    const changes=[0,0,0];
    for(let i=0;i<256;i++){
      const values=[9,10].map(n=>{
        const damage=base+random(i+2)%(31+2*n);
        assert.deepEqual(attack(0x4f+index,n,211,i),[damage,true,2,0]);
        return damage;
      });
      changes[1+Math.sign(values[1]-values[0])]++;
    }
    assert.deepEqual(changes,[177,49,30]);
  }
  for(const n of [9,10]){
    const hist=Array(8).fill(0);
    for(let seed=0;seed<256;seed++){
      let hits=0,damage=0;
      for(let j=1;j<=7;j++){
        if(random(seed+j)%101<=threshold(n)) damage+=250+random(++hits)%21;
      }
      hist[hits]++;
      assert.deepEqual(attack(0x7f,n,seed),[damage,true,hits,7]);
    }
    assert.deepEqual(hist,n===9?[0,0,4,10,31,61,103,47]:[0,0,3,6,23,54,106,64]);
  }
});
