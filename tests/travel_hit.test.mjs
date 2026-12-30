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

test('体術の命中条件と敵のすばやさ・ぼうぎょ',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const thresholds=[];
  let damaged=false;
  const end=Error("回数減算後");
  const call=createCpu(a=>{
    if(a===0x41f1 && ram[0x2100]===13) throw end;
    // 演出とメッセージの呼び出しを省く。
    if(a===0x1e0 || (ram[0x2100]===12 && a===0x20)) return 0xc9;
    if(a===0x694e && ram[0x2100]===12) damaged=true;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xcfb3) thresholds.push(v);
    ram[a]=v;
  },bootSP,0,0);
  const init=call.save();
  const word=a=>ram[a]+256*ram[a+1];
  const random=i=>rom[0x3c000+(i&255)];
  function attack(item,n,count,seed,enemy,def,ally=20,str=20,magic=20){
    const id=1;
    thresholds.length=0;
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
    ram[0xd50e]=str;
    ram[0xd510]=magic;
    ram[0xd50f]=enemy;
    ram[0xd511]=def;
    ram[0xd00f]=ally;
    ram.set([id,1,rom[0x33f80+id]],0xd02a);
    ram.set([item,0,count],0xd012);
    ram.set([item,0,5,0],0xd043);
    ram.set([0,0,255],0xd803);
    call.restore(init);
    try{
      call(0x417b);
      assert.fail('減算後の停止位置を通過しなかった');
    }catch(e){ if(e!==end) throw e; }
    const label=[item,n,count,seed,enemy,def,ally,str,magic].join('/');
    const speed=(ally+2*(n+5))&255;
    const penalty=2*Math.max(0,enemy-speed)&255;
    const limit=Math.max(0,97-penalty);
    assert.equal(ram[0xcfab],speed,label);
    assert.deepEqual(thresholds,[penalty,limit],label);
    const hit=random(seed+1)%(count+1)<=limit;
    const base=0x32f80+8*item;
    const power=(rom[base+5]-count)*rom[base+4];
    const raw=power+random(seed+2)%(speed+1)-5*def;
    const damage=hit?Math.max(0,raw)*(count===1?3:1):0;
    assert.equal(ram[0xd014],count-1,label);
    assert.equal(ram[0xc0a6],211,label);
    assert.equal(ram[0xc0a5],(seed+1+Number(hit))&255,label);
    assert.equal(word(0xcf74),damage,label);
    assert.equal(damaged,damage>0,label);
    assert.equal(word(0xd541),Math.max(0,999-damage),label);
    return [((ram[0xc0a5]-seed)&255)-1,Number(damaged)];
  }
  for(const n of [9,10]){
    for(const ally of [0,20,99,225,226]){
      for(let enemy=0;enemy<256;enemy++) attack(0x4f,n,20,0,enemy,10,ally);
    }
    for(let item=0x4f;item<=0x54;item++){
      for(let def=0;def<256;def++) attack(item,n,1,0,60,def);
    }
    for(const [str,magic] of [[0,20],[255,20],[20,0],[20,255]]){
      for(const enemy of [60,97]) attack(0x4f,n,20,0,enemy,10,20,str,magic);
    }
    // 各行の末尾は9個・10個の命中数。防御で0になる場合はHP減少数も指定。
    for(const [enemy,count,def,nine,ten,reduced] of [
      [86,20,10,256,256],[87,20,10,244,256],[88,20,10,220,256],[89,20,10,196,244],
      [96,20,10,26,76],[97,20,10,13,52],[99,20,10,13,13],
      [97,1,10,128,256],[99,1,10,128,128],
      [60,20,56,256,256,250],[60,20,66,256,256,0],[97,20,56,13,52]
    ]){
      let hits=0,positive=0;
      for(let seed=0;seed<256;seed++){
        const [hit,dealt]=attack(0x4f,n,count,seed,enemy,def);
        hits+=hit;
        positive+=dealt;
      }
      assert.equal(hits,n===9?nine:ten);
      assert.equal(positive,reduced??hits);
    }
  }
});
