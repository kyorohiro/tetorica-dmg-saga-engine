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

test('秘宝01・02を9個または10個装備したときの戦闘用の能力値',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  // 戦闘スクリプトの呼び出しと終了だけを仮設する。
  const wrapper=[5,0,0,0x1f];
  const reads=[];
  const call=createCpu(a=>{
    if(a===0xc2dc || a===0xc2de) reads.push(a);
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
  // 乗り物枠2・3で00:84を取得した直後。装備なしも比較する。
  for(const ten of [1,2]) for(const id of [1,2,255]) for(let owner=0;owner<4;owner++){
    ram.fill(0);
    ram[0xc2a0]=0xe4;
    ram[0xc2d9]=75;
    const counts=[9,ten===1?10:9,ten===2?10:9,7,9,9,9,9,1,1,1,0,0,1];
    counts.forEach((n,i)=>{
      if(n) ram.set([n,rom[0x33f80+i]],0xc2da+2*i);
    });
    for(let i=0;i<5;i++){
      const base=0xc200+32*i;
      ram.set([20+i,30+i],base+12);
      ram.fill(255,base+15,base+32);
    }
    ram[0xc21f+32*owner]=id;
    run(1,0x5b26);
    run(13,0x405b);
    assert.equal(ram[0xd02a+256*owner],id);
    ram[0xff8b]=1;
    for(let actor=0;actor<4;actor++){
      const target=(actor+1)%4;
      ram[0xcf12]=actor;
      ram[0xcf15]=target;
      const bonus=(who,item)=>who===owner && id===item ? counts[item]+5 : 0;
      const label=JSON.stringify({ten,id,owner,actor,target});
      reads.length=0;
      assert.equal(evaluate(0x69fe,0xcfab),20+actor+bonus(actor,1),label);
      assert.equal(evaluate(0x686b,0xcfac),30+actor+bonus(actor,2),label);
      assert.equal(evaluate(0x6891,0xcfa4),30+target+bonus(target,2),label);
      const expected=[];
      if(bonus(actor,1)) expected.push(0xc2dc);
      if(bonus(actor,2) || bonus(target,2)) expected.push(0xc2de);
      assert.deepEqual(reads,expected,label);
    }
    for(let i=0;i<4;i++){
      const base=0xd000+256*i;
      assert.deepEqual([...ram.slice(base+15,base+17)],[20+i,30+i]);
    }
  }
});
