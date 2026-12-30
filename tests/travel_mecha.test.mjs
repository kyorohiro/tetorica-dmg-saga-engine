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

test('メカの体術と使用回数',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const speed=[],slots=[];
  let damaged=false;
  const end=Error("回数減算後");
  const call=createCpu(a=>{
    if((a===0x5616 && ram[0x2100]===1) || (a===0x40b5 && ram[0x2100]===13)) return 0xc9;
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
  function run(bank,pc){
    call.restore(init);
    ram[0xff88]=ram[0x2100]=bank;
    call(pc);
  }
  function equip(item,n,count){
    ram.fill(0);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xc2a0]=0xe4;
    ram[0xc205]=3;
    ram.set([244,1,244,1,20,20,20,10],0xc207);
    ram.fill(255,0xc20f,0xc220);
    ram.set([item,count],0xc2b9);
    run(1,0x5685);
    assert.deepEqual([...ram.slice(0xc20f,0xc211)],[item,count]);
    ram[0xc2d9]=n;
    ram.set([16+n,rom[0x33f81]],0xc2dc);
    run(13,0x405b);
    assert.equal(ram[0xd00b],3);
    assert.equal(ram[0xd014],count);
    ram[0xff8b]=1;
    ram.set([1,1],0xd500);
    ram[0xd50a]=1;
    ram.set([231,3,20,60,20,10],0xd50c);
    ram.fill(255,0xd512,0xd52d);
    ram.set([0,231,3],0xd540);
    ram.set([item,0,5,0],0xd043);
    ram.set([0,0,255],0xd803);
  }
  function attack(seed){
    speed.length=slots.length=0;
    damaged=false;
    ram[0xc0a6]=211;
    ram[0xc0a5]=seed;
    try{
      run(13,0x417b);
      assert.fail('減算後の停止位置を通過しなかった');
    }catch(e){ if(e!==end) throw e; }
  }
  const random=i=>rom[0x3c000+(i&255)];
  const stats=[
    // 装備後のすばやさ、9個と10個の順で判定通過数・正のダメージ数・最大威力
    [22,[234,90,20],[246,96,22]],
    [26,[256,126,29],[256,126,31]],
    [30,[256,152,38],[256,160,40]],
    [38,[256,192,51],[256,192,53]],
    [46,[256,232,69],[256,232,71]],
    [52,[256,256,90],[256,256,92]]
  ];
  for(let item=0x4f;item<=0x54;item++){
    const max=rom[0x33e80+item];
    const power=rom[0x32f84+8*item],effective=rom[0x32f85+8*item]-5;
    const [base,nine,ten]=stats[item-0x4f];
    // 装備補正が同じまま種別だけを変え、最後の1回の分岐を比較する。
    equip(item,9,1);
    const control=ram.slice();
    for(const type of [0,1,2,3]){
      ram.set(control);
      ram[0xd00b]=type;
      attack(0);
      const roll=random(2)%(base+29);
      assert.equal(ram[0xcfb9],type===3?effective:1);
      const damage=type===3?Math.max(0,5*power+roll-50):3*((effective+4)*power+roll-50);
      assert.equal(word(0xcf74),damage);
      assert.equal(ram[0xd014],0);
    }
    for(const n of [9,10]){
      const agility=base+2*(n+5);
      const threshold=Math.min(97,97+2*(agility-60));
      for(let count=1;count<=max;count++){
        equip(item,n,count);
        assert.equal(ram[0xd00f],base);
        const before=ram.slice();
        const all=count===1 || count===max || count===20;
        let hits=0,positive=0,highest=0;
        for(let seed=0;seed<256;seed+=all?1:64){
          ram.set(before);
          attack(seed);
          const label=[item,n,count,seed].join('/');
          const hit=random(seed+1)%(effective+1)<=threshold;
          const roll=random(seed+2)%(agility+1);
          const damage=hit?Math.max(0,5*power+roll-50):0;
          assert.equal(ram[0xcfb9],effective,label);
          assert.equal(ram[0xd014],count-1,label);
          assert.deepEqual(speed,[base,base+5+n,agility],label);
          assert.deepEqual(slots,[0xc2dc,0xc2dc],label);
          assert.equal(ram[0xcfb3],threshold,label);
          assert.equal(ram[0xc0a6],211,label);
          assert.equal(ram[0xc0a5],(seed+1+Number(hit))&255,label);
          assert.equal(word(0xcf74),damage,label);
          assert.equal(damaged,damage>0,label);
          assert.equal(word(0xd541),999-damage,label);
          hits+=Number(hit);
          positive+=Number(damaged);
          highest=Math.max(highest,damage);
        }
        if(all) assert.deepEqual([hits,positive,highest],n===9?nine:ten);
        // 最後の乱数位置について、書き戻し、回復、装備解除も続ける。
        run(13,0x437e);
        assert.deepEqual([...ram.slice(0xc20f,0xc211)],[item,count-1]);
        ram[0xff8b]=0;
        run(1,0x636c);
        assert.deepEqual([...ram.slice(0xc20f,0xc211)],[item,count-1]);
        run(1,0x5685);
        assert.deepEqual([...ram.slice(0xc2b9,0xc2bb)],count===1?[255,255]:[item,count-1]);
        assert.deepEqual([...ram.slice(0xc20f,0xc211)],[255,255]);
        assert.equal(ram[0xc20c],20);
      }
    }
  }
});
