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

test('体術の残り使用回数とすばやさのマギによる威力差',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const speed=[],slots=[];
  let damaged=false;
  const end=Error("回数減算後");
  const call=createCpu(a=>{
    if(a===0x41f1 && ram[0x2100]===13) throw end;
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
  const init=call.save();
  const word=a=>ram[a]+256*ram[a+1];
  function attack(item,n,count,seed){
    const id=1;
    speed.length=slots.length=0;
    damaged=false;
    ram.fill(0);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff88]=ram[0x2100]=13;
    ram[0xff8b]=1;
    ram[0xc0a6]=211;
    ram[0xc0a5]=seed;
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
    ram.set([item,0,count],0xd012);
    ram.set([item,0,5,0],0xd043);
    ram.set([0,0,255],0xd803);
    call.restore(init);
    try{
      call(0x417b);
      assert.fail('減算後の停止位置を通過しなかった');
    }catch(e){ if(e!==end) throw e; }
    const {hit,damage}=predict(item,n,count,seed);
    const label=[item,n,count,seed].join('/');
    assert.equal(ram[0xcfb9],count,label);
    assert.equal(ram[0xd014],count-1,label);
    assert.deepEqual(speed,[20,25+n,30+2*n],label);
    assert.deepEqual(slots,[0xc2dc,0xc2dc],label);
    assert.equal(ram[0xcfb3],n===9?73:77,label);
    assert.equal(ram[0xc0a6],211,label);
    assert.equal(ram[0xc0a5],(seed+1+Number(hit))&255,label);
    assert.equal(word(0xcf74),damage,label);
    assert.equal(damaged,damage>0,label);
    assert.equal(word(0xd541),Math.max(0,999-damage),label);
  }
  const random=i=>rom[0x3c000+(i&255)];
  function predict(item,n,count,seed){
    const base=0x32f80+8*item;
    const hit=random(seed+1)%(count+1)<=(n===9?73:77);
    const roll=random(seed+2)%(31+2*n);
    const raw=(rom[base+5]-count)*rom[base+4]+roll-50;
    const damage=hit?Math.max(0,raw)*(count===1?3:1):0;
    return {hit,damage};
  }
  // 個数を9から10に変えたときの減少、同値、増加、計算値の差の総和。
  const totals=[
    [14670,5661,2709,39309],[14102,3925,2453,38262],
    [12390,3430,2100,31680],[10620,2940,1800,27280],
    [8850,2450,1500,22880],[7080,1960,1200,18480]
  ];
  const full=process.env.SAGA_MARTIAL_FULL==='1';
  for(let item=0x4f;item<=0x54;item++){
    const max=rom[0x33e80+item];
    const total=[0,0,0,0];
    for(let count=max;count>=1;count--){
      const changes=[0,0,0,0];
      for(let seed=0;seed<256;seed++){
        const delta=predict(item,10,count,seed).damage-predict(item,9,count,seed).damage;
        changes[1+Math.sign(delta)]++;
        changes[3]+=delta;
        if(full || count===max || count===1 || seed%64===0){
          for(const n of [9,10]) attack(item,n,count,seed);
        }
      }
      if(count<=73) assert.deepEqual(changes,[177,49,30,count===1?1320:440]);
      changes.forEach((value,i)=>total[i]+=value);
    }
    assert.deepEqual(total,totals[item-0x4f]);
  }
});
