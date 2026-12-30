import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('00:3C → 01:D0 戦闘DCと肉の選択窓で CCA0 から30バイトを退避・復元',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=500000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const r=new Uint8Array(65536);
  // 描画、待機、戦闘後の地形再構築などを省略。
  const skip=new Set([0x2cbe,0x754,0xe06,0x10,0x1915,0x18,0xa4,0xac,0x2f7f,0x1a97,0x68f]);
  const trace=[],active=[],writes=[];
  let declined,won;
  const base=0xcca0;
  function check(){
    assert.equal(r[0xc779]+256*r[0xc77a],base+active.length);
    assert.deepEqual([...r.slice(base,base+active.length)],active);
    trace.push([r[0xc77d],active.length]);
  }
  const frame=window=>[...r.slice(0xffa0,0xffa4),...(window?r.slice(0xc77e,0xc785):[])];
  const call=createCpu(pc=>{
    const bank=r[0x2100];
    if(pc===0x86a || pc===0x14fc){
      check();
      active.push(...frame(pc===0x14fc));
    }
    if(pc===0x1517)check();
    if(pc===0x8b9 || pc===0x1550){
      const restored=frame(pc===0x1550);
      assert.deepEqual(restored,active.splice(-restored.length));
      check();
    }
    if(pc===0xf10)assert.deepEqual([...r.slice(0xffa1,0xffa4)],[11,0xbe,0x66]);
    if(bank===10||bank===11){
      if([0x728,0x731,0x1045,0xcc2,0x2d00,0x1570,0x1a9,0x1ad].includes(pc))return 0xc9;
      if(pc===0x1a7)return 0x3e;
      if(pc===0x1a8)return 1;
    }
    if(skip.has(pc))return 0xc9;
    if(bank===13){
      if(pc===0x412a){
        // 最初の行動選択で敵全滅を与え、4217から勝利処理を実行。
        won=true;
        for(const a of [0xd501,0xd601,0xd701]) r[a]=0;
      }
      if(pc>=0x412a&&pc<0x412d) return [0xc3,0x17,0x42][pc-0x412a];
      if(pc===0x4157) r[0xff89]=2;
      if(pc===0x4160) r[0xff89]=0;
      if(pc===0x1d4||pc===0x1d7||pc===0x550) return 0xc9;
    }
    if(bank===1){
      if([0x6f6f,0x01ef,0xac,0x174,8].includes(pc)) return 0xc9;
      if(pc===0x01b9){
        assert.equal(declined,false);
        declined=true;
        r[0xff8c]=255;
        return 0xc9;
      }
    }
    if((bank===12||bank===13)&&(pc===0x1e0||pc===0x1e3)) return 0xc9;
    if(bank===12&&pc===0x20) return 0xc9;
    if(pc>=0x8000) return r[pc];
    return rom[pc<0x4000?pc:(bank-1)*0x4000+pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000),a.toString(16));
    if(a>=base && a<0xcd00)writes.push(a-base);
    r[a]=v;
  },bootSP,0,0);
  r.set(rom.subarray(0xe6,0xef),0xc0e0);
  for(let i=0;i<4;i++) r.set([100,0,100,0,90,90,90,90],0xc207+32*i);
  r[0xc204]=111;
  r[0xc205]=2;
  r[0xc207]=r[0xc209]=188;
  r.fill(255,0xc20f,0xc21f);
  r.set([140,4,181,2,228,254,230,254],0xc20f);
  r[0xff88]=r[0x2100]=7;
  seedDialogueStack(r);
  r.set([0xcb,0,0xc9],0xc0e9);
  r[0xc2a0]=0xe4;
  r[0xc2b9]=0x79;
  const initial=call.save(),ram=r.slice();
  let menus=0;
  for(let seed=0;seed<256;seed++){
    r.set(ram);r[0xc2f6]=0x90;
    r[0xff44]=0x90;
    r[0xc0a6]=seed;
    initial.registers.set([0,0x3c],2);
    call.restore(initial);
    declined=won=false;
    trace.length=writes.length=0;
    call(0x819);
    assert.ok(won);
    assert.deepEqual(active,[]);
    assert.deepEqual(trace,[[0,0],[1,4],[2,8],[2,19],[2,19],[2,19],
      ...(declined?[[2,19],[2,30],[2,19]]:[]),[2,8],[1,4],[0,0]]);
    assert.deepEqual(writes,[...Array(23).keys(),...(declined?Array.from({length:11},(_,i)=>19+i):[])]);
    if(declined)menus++;
  }
  assert.equal(menus,75);
});
