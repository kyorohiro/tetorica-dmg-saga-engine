import {enemyRecord,initialHP} from '../docs/viewer/enemies.mjs';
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

test('固定戦闘の敵初期化とパンチの命中境界',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const thresholds=[];
  let stop;
  const end=Error('区間終了');
  const call=createCpu(a=>{
    const bank=ram[0x2100];
    if(a===stop && bank===13) throw end;
    if(a===0x1e0 || (bank===12 && a===0x20)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(bank-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xcfb3) thresholds.push(v);
    ram[a]=v;
  },bootSP,0,0);
  const init=call.save();
  function run(from,to,id=0){
    stop=to;
    init.registers[1]=id;
    call.restore(init);
    try{
      call(from);
      assert.fail('停止位置を通過しなかった');
    }catch(e){ if(e!==end) throw e; }
  }
  const word=a=>ram[a]+256*ram[a+1];
  const records=Array.from({length:256},(_,i)=>enemyRecord(rom,i));
  function prepare(id,seed){
    ram.fill(0);
    ram.set([0x3e,0,0xc3],0xc0e4);
    ram[0xff88]=ram[0x2100]=13;
    ram[0xff8b]=1;
    ram[0xc0ab]=seed;
    run(0x2b14,0x2b82,id);
    assert.equal(ram[0xc0ab],(seed+3)&255);
    run(0x4000,0x405b);
    let hi=ram[0xc0a7]=seed,lo=ram[0xc0a8]=255-seed;
    run(0x407f,0x408f);
    let group=5;
    for(let i=0;i<3;i++){
      const count=ram[0xcfe0+2*i];
      if(!count) continue;
      const enemy=rom[0x36c70+5*(id&127)+i];
      const base=group++*256+0xd000;
      const data=0x36f80+10*enemy;
      assert.equal(ram[base],count);
      assert.equal(ram[base+1],count);
      assert.equal(ram[base+10],enemy);
      assert.deepEqual(ram.subarray(base+12,base+18),new Uint8Array(rom.buffer,rom.byteOffset+data+2,6));
      const record=records[enemy];
      for(const [slot,n] of record.abilities.entries()) assert.equal(ram[base+18+3*slot],n);
      for(let j=0;j<count;j++) {
        const hp=word(base+65+j*8);
        assert.equal(hp,initialHP(record,rom[0x3c000+(++lo&255)],rom[0x3c000+(++hi&255)]));
        assert.ok(hp>=record.minHP && hp<=record.hp && hp>0);
      }
    }
    assert.equal(ram[0xc0a7],hi&255);
    assert.equal(ram[0xc0a8],lo&255);
    assert.equal(ram[0xc0a5],0);
  }
  // 固定引数、グループ番号、敵番号、すばやさの組を収集する。
  const fast=new Set();
  for(let id=0;id<255;id++){
    for(let seed=0;seed<256;seed++){
      prepare(id,seed);
      for(const base of [0xd500,0xd600,0xd700]){
        if(ram[base+15]>=85) fast.add([id.toString(16),(base-0xd000)>>8,ram[base+10].toString(16),ram[base+15]].join('/'));
      }
    }
  }
  assert.deepEqual([...fast],[
    '0/5/ff/99','2/7/ee/85','78/6/71/86','80/5/fe/99',
    '8d/5/ec/90','8e/5/bd/94','f8/5/71/86','f8/6/71/86'
  ]);
  const random=i=>rom[0x3c000+(i&255)];
  for(const [id,group,ally,count,nine,ten] of [
    [2,7,20,20,256,256],[2,7,18,20,244,256],[2,7,8,1,128,256],
    [0x8d,5,20,20,172,220],[0x8e,5,20,20,76,124],
    [0x80,5,20,20,13,13],[0x80,5,20,1,128,128],[0x80,5,22,1,128,256]
  ]){
    prepare(id,0);
    const base=0xd000+group*256;
    const enemy=ram[base+15],def=ram[base+17],hp=word(base+65);
    assert.ok(hp>0);
    ram[0xd000]=ram[0xd001]=1;
    ram.set([231,3,20,ally,20,10],0xd00c);
    ram.fill(255,0xd012,0xd02d);
    ram.set([1,1,rom[0x33f81]],0xd02a);
    ram.set([0x4f,0,count],0xd012);
    ram.set([0,231,3,0x4f,0,group,0],0xd040);
    ram.set([0,0,255],0xd803);
    const snapshot=ram.slice();
    for(const n of [9,10]){
      let hits=0,positive=0;
      for(let seed=0;seed<256;seed++){
        ram.set(snapshot);
        ram[0xc2dc]=16+n;
        ram[0xc0a5]=seed;
        thresholds.length=0;
        run(0x417b,0x41f1);
        const speed=ally+2*(n+5);
        const penalty=2*(enemy-speed);
        const limit=Math.max(0,97-penalty);
        const hit=random(seed+1)%(count+1)<=limit;
        const raw=(90-count)*4+random(seed+2)%(speed+1)-5*def;
        const damage=hit?Math.max(0,raw)*(count===1?3:1):0;
        assert.equal(ram[0xcfab],speed);
        assert.deepEqual(thresholds,[penalty,limit]);
        assert.equal(ram[0xc0a5],(seed+1+Number(hit))&255);
        assert.equal(word(0xcf74),damage);
        assert.equal(word(base+65),Math.max(0,hp-damage));
        assert.equal(ram[0xd014],count-1);
        hits+=hit;
        positive+=word(base+65)<hp;
      }
      assert.equal(hits,n===9?nine:ten);
      assert.equal(positive,id===2 && count===1?hits:0);
    }
  }
});
