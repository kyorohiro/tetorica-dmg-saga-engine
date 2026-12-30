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

test('07:5F24 通常歩行から初回遭遇までの乱数位置',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=500000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const r=new Uint8Array(65536);
  // Same movement loop and video stubs as returnMap in item_runtime.
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,
    0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const end=Error('編成確定');
  const rng=()=>Array.from(r.subarray(0xc0a9,0xc0ac));
  const position=()=>[r[0xc42c]+5,r[0xc42d]+4];
  const table=i=>rom[0x3c000+(i&255)];
  const trace=[],writes=[];
  let start,formation,people,checks,hit,slot,id;
  const call=createCpu(pc=>{
    if(skip.has(pc)) return 0xc9;
    if(pc===0x289f){
      assert.equal(hit,undefined);
      checks++;
      if(checks===1) assert.deepEqual(position(),[57,8]);
      const index=(start+checks)&255;
      assert.deepEqual(rng(),[index,formation,people]);
      const regs=call.save().registers;
      assert.deepEqual([regs[7],regs[1]],[table(index),11]);
      if(regs[7]<regs[1]) hit=index;
    }
    if(pc===0x28a1 || pc===0x191e){
      trace.push(pc);
      assert.deepEqual(rng(),[hit,formation,people]);
      if(pc===0x191e) assert.equal(r[0xc7f3],255);
    }
    if(pc===0x2b12){
      assert.deepEqual(rng(),[hit,(formation+1)&255,people]);
      const regs=call.save().registers;
      slot=regs[1];
      assert.equal(regs[7],table(formation+1));
      assert.equal(slot,[246,229,195,127,59,25,8,0].findIndex(t=>regs[7]>=t));
    }
    if(pc===0x2b14){
      id=call.save().registers[1];
      assert.equal(id,rom[0x36570+8*0x62+slot]);
    }
    if(pc===0x2b85){
      assert.deepEqual(rng(),[hit,(formation+1)&255,(people+3)&255]);
      throw end;
    }
    if(pc>=0x8000) return r[pc];
    return rom[pc<0x4000?pc:(r[0x2100]-1)*0x4000+pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
    if(a>=0xc0a9 && a<=0xc0ab){
      assert.equal(v,(r[a]+1)&255);
      writes.push(a);
    }
    r[a]=v;
  },bootSP,0,0);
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
  function walk(){
    for(const [key,n] of [[16,1],[128,8],[32,28],[64,3]]){
      for(let i=0;i<n;i++){
        r[0xff89]=key;
        call(0x1a43);
        r[0xff89]=0;
        for(let j=0;j<16 && r[0xc43d];j++) call(0x1a43);
        assert.equal(r[0xc43d],0);
        call(0x1a43);
      }
    }
  }
  assert.deepEqual(Array.from(r.slice(0xc453,0xc456)),[64,0x62,11]);
  assert.deepEqual(rng(),[0,0,0]);
  const arrival=r.slice(),state=call.save();
  function trial(walkIndex,formationIndex,peopleIndex){
    r.set(arrival);
    call.restore(state);
    start=walkIndex;
    formation=formationIndex;
    people=peopleIndex;
    r.set([start,formation,people],0xc0a9);
    trace.length=writes.length=checks=0;
    hit=slot=id=undefined;
    try{walk();}catch(e){
      if(e!==end) throw e;
      assert.ok(checks>=1 && checks<=40);
      assert.notEqual(id,undefined);
      assert.deepEqual(trace,[0x28a1,0x191e]);
      assert.deepEqual(writes,[...Array(checks).fill(0xc0a9),0xc0aa,0xc0ab,0xc0ab,0xc0ab]);
      return;
    }
    assert.equal(hit,undefined);
    assert.equal(checks,40);
    assert.deepEqual(trace,[]);
    assert.deepEqual(writes,Array(40).fill(0xc0a9));
    assert.deepEqual(rng(),[(start+40)&255,formation,people]);
    assert.deepEqual(position(),[44,54]);
    assert.equal(r[0xc2a5]+256*r[0xc2a6],0x5f48);
  }
  const missed=[],hits={},uniform=Array(8).fill(0),matched=Array(8).fill(0);
  for(let i=0;i<256;i++){
    trial(i,0,0);
    if(i===0) assert.deepEqual([checks,hit,...position()],[38,38,30,16]);
    const first=hit;
    if(hit===undefined) missed.push(i);
    else{
      hits[hit]=(hits[hit]??0)+1;
      assert.deepEqual([slot,id],[3,0x61]);
    }
    trial(i,i,i);
    assert.equal(hit,first);
    if(hit!==undefined) matched[slot]++;
    trial(0,i,255-i);
    assert.equal(hit,38);
    uniform[slot]++;
  }
  assert.deepEqual(missed,Array.from({length:26},(_,i)=>38+i));
  assert.deepEqual(hits,{0:1,38:38,104:40,114:10,154:40,169:15,195:26,197:2,212:15,251:39,255:4});
  assert.deepEqual(matched,[9,14,32,62,61,29,15,8]);
  assert.deepEqual(uniform,[10,17,34,68,68,34,17,8]);
});
