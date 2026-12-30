import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 敗北時の一時転送と復帰位置を区別する',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);

  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const moves=[],writes=[],stop=Error();
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x2d00]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(pc===0x200) throw stop;
    if(pc===0x1490){
      moves.push([pc,map(),...position(),...ram.slice(0xc45c,0xc460)]);
      return 0xaf; // 再戦を選ぶ。
    }
    if(pc===0x1491 || pc===0x190f || pc===0x28fd || pc===0x2fb1) return 0xc9;
    if([0x1d0d,0x1c61,0x28b5,0x28f4,0x1bf0].includes(pc))
      moves.push([pc,r[0xc443]*256+r[0xc442],map(),...position()]);
    if(r[0x2100]===13){
      // 再戦は味方生存・敵全滅の判定に進め、復帰処理は実行する。
      if(pc===0x4000){
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157) r[0xff89]=2;
      if([0x20,0x550,0x437e].includes(pc)) return 0xc9;
    }
    if(pc===0x3844 || pc===0x3887) return 0;
    if(pc===0x2cbe || dialogue.has(a)) return 0xc9;
    if(a===0x28a1 || skip.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a>=0xc316 && a<=0xc319) writes.push([a,v]);
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;

  ram[0xff44]=0x90;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc302]=0xd0;
  ram[0xc2fb]=1;
  ram[0xc2d9]=67;
  ram[0xc2fd]=0xff;
  ram.set([0x6d,0],0xc442);
  ram.set([0xf9,0x5f],0xc2a5);
  ram.set([35,10,80,64],0xc42c);
  call(0x391d);
  const initial=ram.slice(),base=call.save();
  const saved=()=>Array.from(ram.slice(0xc316,0xc31a));
  assert.deepEqual(saved(),[0xf9,0x5f,104,15]);
  for(const count of [0,1,255]) for(const flag of [0,1,15]){
    moves.length=writes.length=0;
    ram.set(initial);call.restore(base);
    ram[0xc2a1]=count;
    ram[0xc2fb]=flag;
    ram[0xc763]=1;
    if(flag){
      assert.throws(()=>call(0xf10),e=>e===stop);
      assert.deepEqual(moves,[]);
      assert.deepEqual(writes,[]);
    }else{
      call(0xf10);
      const id=count===0?0xd9e:0xd9f;
      assert.deepEqual(moves,[
        [0x1d0d,id,0x5f24,30,14],[0x1c61,id,0x5f24,30,14],
        [0x1490,0x5fc9,21,29,0x24,0x5f,30,14],
        [0x28b5,0xffff,0x5fc9,21,29],[0x1c61,0xffff,0x5fc9,21,29]
      ]);
      assert.deepEqual(writes,[[0xc319,15],[0xc319,15]]);
      assert.deepEqual(Array.from(ram.slice(0xc45c,0xc460)),[0,0,30,14]);
      assert.deepEqual([ram[0xc2a1],ram[0xc763]],[Math.min(count+1,255),0]);
    }
    assert.deepEqual(saved(),[0xf9,0x5f,104,15]);
    assert.deepEqual([map(),...position(),ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0x5f24,30,14,0,0xd0,67]);
  }
});

test('SM83 配置枠からの予約と移動後に遅延実行するイベントの範囲',local,async()=>{
  const {createCpu}=await import(cpu);
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    if(a===0x3104) return 0xc9;
    return a<0x4000?rom[a]:ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000);
    ram[a]=v;
  },bootSP,0,0);
  const base=call.save();
  base.registers.set([0xc6,9],4);
  ram[0xc605]=3;
  const pending=[],returns=[];
  for(let event=0;event<=0xffff;event++){
    call.restore(base);
    ram.fill(0xff,0xc442,0xc446);
    ram[0xc609]=event&255;
    ram[0xc60a]=event>>8;
    call(0x3092);
    if(ram[0xc445]!==255) pending.push(ram[0xc445]*256+ram[0xc444]);
    if(ram[0xc443]===6 && ram[0xc442]===255) returns.push(event);
  }
  assert.deepEqual(pending,Array.from({length:8},(_,i)=>0xf008+i));
  assert.deepEqual(returns,[0x6ff]);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  assert.ok(!maps.some(m=>m.rows.some(r=>r.type===6 && r.event===255)));
});

test('復帰位置の直接書き込み候補と一時転送の呼び出し',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const refs=[],calls=[];
  for(let i=0;i+2<rom.length;i++){
    const addr=rom.readUInt16LE(i+1)&0xdfff;
    if([0x01,0x11,0x21,0x31,0x08,0xfa,0xea].includes(rom[i]) && addr>=0xc316 && addr<=0xc319)
      refs.push(i);
  }
  assert.deepEqual(refs,[0x1c1d,0x1c2e,0x1c34,0x1c4e,0x1c5e,0x1c9d,0x1ca1,0xa3f9]);
  // バンク02の候補は BC への即値ロードと同じ並びで、直接の書き込み命令ではない。
  assert.equal(rom[0xa3f9],1);
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<=0x7ffd;pc++){
    const p=(bank-1)*0x4000+pc;
    if(rom[p]===0x19 && [12,13].includes(rom[p+1])) calls.push([bank,pc,rom.readUInt16BE(p+1)]);
  }
  assert.deepEqual(calls,[[10,0x781a,0xd9f],[10,0x7d93,0xd9e]]);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  assert.ok(!maps.some(m=>[...m.entries,...m.rows].some(r=>r.type===12 || r.type===13)));
});
