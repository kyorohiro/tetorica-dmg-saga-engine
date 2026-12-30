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

test('07:5F24 逃走までの乱数消費と次回の通常遭遇',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=3000000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const r=new Uint8Array(65536);
  // Same movement loop and video stubs as returnMap in item_runtime.
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,
    0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const end=Error('再遭遇');
  const position=()=>[r[0xc42c]+5,r[0xc42d]+4];
  const checks=[],turns=[],events=[],fieldWrites=[],groups=[];
  let seed,consumed;
  const call=createCpu(pc=>{
    if(skip.has(pc)||pc===0x2cbe||pc===0x28fd||pc===0x18) return 0xc9;
    const bank=r[0x2100];
    if(pc===0x289f){
      const regs=call.save().registers;
      checks.push([...position(),r[0xc0a9],regs[7],regs[1]]);
      assert.equal(bank,7);
    }
    if(pc===0x2b14) groups.push(call.save().registers[1]);
    if(pc===0x2b85){
      events.push(pc);
      const second=groups.length===2;
      assert.deepEqual([r[0xcfe0],r[0xcfe2],r[0xcfe4]],second?[1,0,3]:[1,1,1]);
      if(second) throw end;
    }
    if(bank===13){
      if(pc===0x4000||pc===0x4146||pc===0x437e) events.push(pc);
      if(pc===0x4120){
        if(!turns.length) assert.deepEqual([consumed,r[0xc0a7],r[0xc0a8]],[2,3,3]);
        turns.push(r[0xd800]);
      }
      // Select escape whenever the menu opens. Keep 4152 -> 01F2 -> 06F4.
      if(pc===0x1da){
        events.push(pc);
        r[0xff8c]=255;
        return 0xc9;
      }
      if(pc===0x4157) r[0xff89]=2;
      if(pc===0x4160) r[0xff89]=0;
      if(pc===0x1d4||pc===0x1d7||pc===0x550) return 0xc9;
    }
    if((bank===12||bank===13)&&(pc===0x1e0||pc===0x1e3)) return 0xc9;
    if(bank===12&&pc===0x20) return 0xc9;
    if(pc===0xf10){
      events.push(pc);
      assert.deepEqual([r[0xff8b],r[0xc763],r[0xc0a9],r[0xc0aa],r[0xc0ab]],[0,0,195,3,3]);
    }
    if(pc>=0x8000) return r[pc];
    return rom[pc<0x4000?pc:(bank-1)*0x4000+pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000),a.toString(16));
    if(a>=0xc0a9&&a<=0xc0ab) fieldWrites.push([a,v]);
    if(a===0xc0a6){
      consumed++;
      assert.equal(v,(seed+consumed)&255);
    }
    r[a]=v;
  },bootSP,0,0);
  r.set(rom.subarray(0xe6,0xef),0xc0e0);
  for(let i=0;i<4;i++) r.set([100,0,100,0,90,90,90,90],0xc207+32*i);
  r[0xff88]=r[0x2100]=7;
  seedDialogueStack(r);
  r.set([0xcb,0,0xc9],0xc0e9);
  r[0xc2a0]=0xe4;
  r[0xc2f6]=0xb0;
  r[0xc2fc]=0x34;
  r[0xc2fd]=0xd3;
  r[0xc2d9]=67;
  call(0xf48);
  r[0xc294]=0;
  r.set([0xe8,0x5f],0xc2a5);
  r.set([27,59,80,64],0xc42c);
  r.set([0x8c,6],0xc442);
  call(0x391d);
  assert.deepEqual(position(),[57,8]);
  function step(key){
    r[0xff89]=key;
    call(0x1a43);
    r[0xff89]=0;
    for(let j=0;j<16 && r[0xc43d];j++) call(0x1a43);
    assert.equal(r[0xc43d],0);
    call(0x1a43);
  }
  const state=call.save(),arrival=r.slice(),histogram={};
  for(seed=0;seed<256;seed++){
    call.restore(state);
    r.set(arrival);
    checks.length=turns.length=events.length=fieldWrites.length=groups.length=consumed=0;
    r.set([seed,0,0,194,2,0],0xc0a6);
    try{
      step(16);
      step(128);
      step(128);
      assert.fail('再遭遇なし');
    }catch(e){if(e!==end) throw e;}
    assert.deepEqual(events,[0x2b85,0x4000,0x1da,0x4146,0x437e,0xf10,0x2b85]);
    assert.deepEqual(turns,consumed===3?[0]:[2,0]);
    assert.deepEqual(checks,[[57,8,195,8,11],[57,9,196,161,11],[57,10,197,3,11]]);
    assert.deepEqual(groups,[0x61,0xe1]);
    assert.deepEqual(fieldWrites,[
      [0xc0a9,195],[0xc0aa,3],[0xc0ab,1],[0xc0ab,2],[0xc0ab,3],
      [0xc0a9,196],[0xc0a9,197],[0xc0aa,4],[0xc0ab,4],[0xc0ab,5],[0xc0ab,6]
    ]);
    histogram[consumed]=(histogram[consumed]??0)+1;
  }
  assert.deepEqual(histogram,{3:193,9:3,10:4,11:12,12:15,13:16,14:8,15:3,16:2});
});
