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
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 でレース受付4枠と63個の門への帰路を確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let gate=false;
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const start=new Error("race start");
  const payment=[];
  const call=createCpu(a=>{
    if(a===0xf83 || (payment.length===1 && (a===0xf98 || a===0x3a6)))payment.push(a);
    if(a===0x391d && map()===0x5a5e && ram[0xc443]===0xf0 && ram[0xc442]===3) throw start;
    // 二択の入力に「はい」を返す。1490の分岐は実行する。
    if(gate && [0x14e3,0x4a6,0x1518].includes(a)) return 0xc9;
    if(a===0x1498)return 0;
    if(a>=0x18d5 && a<=0x18d7)return [0x3e,0,0xc9][a-0x18d5];
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc442]);
    if(a===0x1ad9) transfers.push(256*ram[0xc443]+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || (gate && dialogue.has(a))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    call(0x1a43);
  }
  function walk(path){
    for(const k of path) step({U:64,D:128,L:32,R:16}[k]);
  }
  const at=(id,x,y)=>assert.deepEqual([map(),...position()],[id,x,y]);
  for(let i=0;i<4;i++) for(const count of [59,62,63]){
    gate=false;
    ram.fill(0);
    call.restore(initial);
    events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xa3;
    ram[0xc2d9]=count;
    ram.set([232,3],0xc2a2);
    ram[0xc0a9]=38;
    ram.set([0x4e,0x59],0xc2a5);
    ram.set([0x1f,6],0xc442);
    call(0x391d);
    at(0x5943,20,10);
    walk('DDDD'+'L'.repeat(14));
    at(0x5969,16,22);
    const dx=7+2*i, x=5+8*i;
    walk('U'.repeat(15)+'R'.repeat(dx)+'UU');
    at(0x59e8,x,11);
    assert.deepEqual(transfers,[0x624,0x62b+3*i]);
    gate=true;
    const state=call.save(), memory=ram.slice();
    const before=transfers.length;
    const fee=[1000,800,600,0][i];
    const amounts=new Set([0,Math.max(0,fee-1),fee,fee+1,1000,65535,65536,65536+fee-1]);
    for(const amount of amounts){
      call.restore(state);
      ram.set(memory);
      events.length=0;
      transfers.length=before;
      ram.set([amount,amount>>8,amount>>16],0xc2a2);
      ram[0xff89]=1;
      payment.length=0;
      assert.throws(()=>call(0x1a43),e=>e===start);
      at(0x5a5e,3,55);
      assert.deepEqual(events,[0xc2+i]);
      assert.deepEqual(payment,fee?[0xf83,amount<fee?0xf98:0x3a6]:[]);
      assert.deepEqual([ram[0xc2ff]&15,ram[0xc305]&15],[i+1,i+1]);
      assert.equal(ram[0xc2a2]+256*ram[0xc2a3]+65536*ram[0xc2a4],Math.max(0,amount-fee));
    }

    call.restore(state);
    ram.set(memory);
    events.length=0;
    transfers.length=before;
    gate=false;
    at(0x59e8,x,11);
    walk('DDD');
    at(0x5969,16+dx,7);
    walk('L'.repeat(dx)+'D'.repeat(16));
    at(0x5943,6,15);
    walk('RUUUUU'+'R'.repeat(13)+'U');
    at(0x594e,32,61);
    assert.deepEqual(transfers.slice(2),[0x6ff,0x625,0x61e]);
    ram[0xff89]=64;
    for(let n=0;n<1300 && position()[1]>2;n++) call(0x1a43);
    ram[0xff89]=0;
    for(let n=0;n<16;n++) call(0x1a43);
    at(0x594e,32,2);
    walk('DDRRRRRRURUR');
    at(0x594e,40,2);
    gate=true;
    ram[0xff89]=64;
    call(0x1a43);
    ram[0xff89]=0;
    if(count===63) call(0x1a43);
    assert.deepEqual(events,[0x32,4,4,0x4b]);
    assert.equal(ram[0xc2d9],count);
    assert.equal(ram[0xc2a2]+256*ram[0xc2a3],1000);
    if(count===63) at(0x61fe,19,22);
    else at(0x594e,40,2);
  }
});
