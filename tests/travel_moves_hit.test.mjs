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

test('体術6種の初期命中境界と敵EE・FEの防御による差',local,async()=>{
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
  function attack(item,n,count,seed,enemy,def){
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
    ram[0xd50f]=enemy;
    ram[0xd511]=def;
    ram.set([id,1,rom[0x33f80+id]],0xd02a);
    ram.set([item,0,count],0xd012);
    ram.set([item,0,5,0],0xd043);
    ram.set([0,0,255],0xd803);
    call.restore(init);
    try{
      call(0x417b);
      assert.fail('減算後の停止位置を通過しなかった');
    }catch(e){ if(e!==end) throw e; }
    const label=[item,n,count,seed,enemy,def].join('/');
    const speed=20+2*(n+5);
    const penalty=2*Math.max(0,enemy-speed)&255;
    const limit=Math.max(0,97-penalty);
    assert.equal(ram[0xcfab],speed,label);
    assert.deepEqual(thresholds,[penalty,limit],label);
    const hit=random(seed+1)%(count+1)<=limit;
    const base=0x32f80+8*item;
    const power=(rom[base+5]-count)*rom[base+4];
    const raw=power+random(seed+2)%(speed+1)-5*def;
    const damage=hit?Math.max(0,raw)*(count===1?3:1):0;
    assert.equal(ram[0xcfb9],count,label);
    assert.equal(ram[0xd014],count-1,label);
    assert.equal(ram[0xc0a6],211,label);
    assert.equal(ram[0xc0a5],(seed+1+Number(hit))&255,label);
    assert.equal(word(0xcf74),damage,label);
    assert.equal(damaged,damage>0,label);
    assert.equal(word(0xd541),Math.max(0,999-damage),label);
    return [((ram[0xc0a5]-seed)&255)-1,Number(damaged),word(0xcf74)];
  }
  function sweep(item,n,count,enemy,def){
    const totals=[0,0,0]; // 命中数、HP減少数、計算値の合計
    for(let seed=0;seed<256;seed++){
      const values=attack(item,n,count,seed,enemy,def);
      for(let i=0;i<3;i++) totals[i]+=values[i];
    }
    return totals;
  }
  const stats=id=>{
    const offset=0x36f80+10*id;
    return [rom[offset+5],rom[offset+7]];
  };
  const ee=stats(0xee),fe=stats(0xfe);
  assert.deepEqual(ee,[85,69]);
  assert.deepEqual(fe,[99,99]);
  // 初期回数で全位置命中する上限（マギ9個）、EE初期、FE残り20、FE残り1。
  const rows=[
    [51,[[72,0,0],[84,0,0]],[[13,0,0],[13,0,0]],[[128,0,0],[128,0,0]]],
    [56,[[85,0,0],[97,0,0]],[[13,0,0],[13,0,0]],[[128,0,0],[128,0,0]]],
    [61,[[96,0,0],[112,0,0]],[[13,0,0],[13,0,0]],[[128,128,23745],[128,128,24714]]],
    [66,[[108,0,0],[124,0,0]],[[13,12,271],[13,10,223]],[[128,128,57921],[128,128,58890]]],
    [71,[[121,41,393],[141,55,588]],[[13,13,1506],[13,13,1452]],[[128,128,108993],[128,128,109962]]],
    [76,[[154,154,24389],[178,178,28407]],[[13,13,3261],[13,13,3207]],[[128,128,182721],[128,128,183690]]]
  ];
  for(const [index,[max,initialEE,twentyFE,lastFE]] of rows.entries()){
    const item=0x4f+index,count=rom[0x33e80+item];
    assert.equal(count,90-10*index);
    for(const n of [9,10]){
      const boundary=max+2*(n-9);
      for(let enemy=0;enemy<=99;enemy++) attack(item,n,count,0,enemy,10);
      assert.equal(sweep(item,n,count,boundary,10)[0],256);
      assert.ok(sweep(item,n,count,boundary+1,10)[0]<256);
      assert.deepEqual(sweep(item,n,count,...ee),initialEE[n-9]);
      assert.deepEqual(sweep(item,n,20,...fe),twentyFE[n-9]);
      assert.deepEqual(sweep(item,n,1,...fe),lastFE[n-9]);
    }
  }
});
