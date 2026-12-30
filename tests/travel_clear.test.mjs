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

test('秘宝10個の装備からF0:18前後の個別枠・合計・戦闘値を追う',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  // 戦闘スクリプトの呼び出しと終了だけを仮設する。
  const wrapper=[5,0,0,0x1f];
  const call=createCpu(a=>{
    if(a===0x3c93 || a===0x367b || a===0x1b66) return 0xc9;
    if(a>=0x7ff0 && a<=0x7ff3 && ram[0x2100]===12) return wrapper[a-0x7ff0];
    if(a===0x40b5 && ram[0x2100]===13) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  function run(bank,pc){
    ram[0x2100]=ram[0xff88]=bank;
    call(pc);
  }
  function evaluate(pc,result){
    wrapper[1]=pc&255;
    wrapper[2]=pc>>8;
    const state=call.save();
    state.registers.set([0x7f,0xf0],2);
    call.restore(state);
    ram[result]=255;
    run(12,0x4000);
    return ram[result];
  }
  function command(address){
    ram.set([address&255,address>>8],0xffa2);
    run(11,0x710);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],address+3);
  }
  function check(total,counts,id,owner){
    const expected=new Uint8Array(29);
    expected[0]=total;
    counts.forEach((n,i)=>{
      if(n) expected.set([n+(i===id?(owner+1)*16:0),rom[0x33f80+i]],1+2*i);
    });
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),expected);
  }
  function checkEquipment(owner,id,bonus){
    run(1,0x5b56);
    for(let i=0;i<4;i++) assert.equal(ram[0xc21f+32*i],i===owner?id:255);
    run(13,0x405b);
    assert.equal(ram[0xd02a+256*owner],id);
    ram[0xff8b]=1;
    ram[0xcf12]=owner;
    assert.equal(evaluate(0x69fe,0xcfab),20+(id===1?bonus:0));
    assert.equal(evaluate(0x686b,0xcfac),30+(id===2?bonus:0));
    ram[0xff8b]=0;
  }
  for(const ten of [1,2]) for(let owner=0;owner<4;owner++) for(const clear of [true,false]){
    ram.fill(0);
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram[0xc2a0]=0xe4;
    ram[0xc2d9]=75;
    const before=[9,ten===1?10:9,ten===2?10:9,7,9,9,9,9,1,1,1,0,0,1];
    before.forEach((n,i)=>{
      if(n) ram.set([n,rom[0x33f80+i]],0xc2da+2*i);
    });
    for(let i=0;i<5;i++){
      const base=0xc200+32*i;
      ram.set([20,30],base+12);
      ram.fill(255,base+15,base+32);
    }
    ram[0xc21f+32*owner]=ten;
    run(1,0x5b26);
    check(75,before,ten,owner);
    checkEquipment(owner,ten,15);
    if(clear){
      command(0x61c3);
      check(0,[]);
      // 07:616Dの箱を配置し、番号0Bを取得する。
      ram[0xc2f6]=0xb0;
      ram.set(rom.subarray(0x1e16d,0x1e173),0xd000);
      ram[0xd006]=255;
      const placement=call.save();
      placement.registers.set([0,0,0xc6,0,0xd0,0]);
      call.restore(placement);
      run(11,0x339a);
      assert.equal(ram[0xc60c],38);
      const state=call.save();
      state.registers.set([10,11,0,0,0xc6,10]);
      call.restore(state);
      run(11,0x3104);
      assert.equal(ram[0xc30a]&64,64);
      check(1,[0,0,0,0,0,0,0,0,0,0,0,1,0,0]);
    }
    command(0x6536);
    const after=clear?[9,9,9,9,9,9,9,9,1,1,1,1,1,1]:
      [9,ten===1?11:9,ten===2?11:9,15,9,9,9,9,1,1,1,1,1,1];
    check(78,after,clear?255:ten,owner);
    const sum=ram.slice(0xc2da,0xc2f6).reduce((n,v,i)=>n+(i%2?0:v&15),0);
    assert.equal(sum,clear?78:86);
    checkEquipment(owner,clear?255:ten,clear?0:16);
    command(0x66b7);
    check(0,[]);
    checkEquipment(owner,255,0);
    assert.equal(ram[0xc30a]&64,clear?64:0);
  }
});
