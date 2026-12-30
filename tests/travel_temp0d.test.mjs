import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {baseline,transfers} from '../docs/viewer/maps.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {bootSP} from './sm83_stack.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

async function machine(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const ram=new Uint8Array(65536),reads=[];
  // 転送直後の地図展開と描画・待機を省く。復帰は退避先の消去直後まで。
  const skip=new Set([0x1aea,0x2f7f,0x10,0x1a97,0x21ea,0x1caf,0x28c2,0x28f4]);
  const call=createCpu(a=>{
    if(skip.has(a))return 0xc9;
    if(a<0x4000)return rom[a];
    if(a>=0x8000)return ram[a];
    if(ram[0x2100]===7)reads.push(a);
    return rom[(ram[0x2100]-1)*0x4000+a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=10;
  ram[0xc468]=0x70;
  ram.set([0x24,0x5f],0xc2a5);
  ram.set([25,10,80,64],0xc42c);
  ram.set([0xf9,0x5f,104,15],0xc316);
  const bytes=(a,n=4)=>Array.from(ram.subarray(a,a+n));
  const position=()=>[...bytes(0xc2a5,2),(ram[0xc42c]+5)&63,(ram[0xc42d]+4)&63,ram[0xc436]];
  return {rom,ram,call,reads,bytes,position};
}

test('SM83 0Dの引数直後から次の命令19と00:A6へ',local,async()=>{
  for(const [pc,arg,y,child] of [[0x7d93,0x9e,37,0x7e7f],[0x781a,0x9f,29,0x7823]]){
    const {rom,ram,call,bytes,position}=await machine();
    const state=call.save();
    state.registers.set([pc>>8,(pc+1)&255],4);
    call.restore(state);
    ram[0xc436]=3;
    call(0x388c);
    const [h,l]=call.save().registers.slice(4,6);
    const next=h*256+l;
    assert.equal(next,pc+3);
    assert.equal(ram[0x2100],10);
    assert.deepEqual(position(),[0xc9,0x5f,21,y,1]);
    assert.deepEqual(bytes(0xc45c),[0x24,0x5f,30|192,14]);
    assert.deepEqual(bytes(0xc316),[0xf9,0x5f,104,15]);
    assert.equal(rom.readUIntBE(9*0x4000+pc,3),0x190d00+arg);
    const {steps,end}=dialogue(rom,{bank:10,pc:next},new Uint8Array(32));
    assert.equal(end,'finished');
    assert.deepEqual([steps[0].op,steps[0].type,steps[0].event],[0x19,0xf0,7]);
    const i=steps.findIndex(s=>s.bank===10 && s.pc===child);
    assert.ok(i>0);
    assert.deepEqual([steps[i+1].bank,steps[i+1].pc],[11,0x677e]);
  }
});

test('SM83 一時退避の空判定と再転送・復帰',local,async()=>{
  for(const old of [[0,0],[0,0x5f],[0x24,0],[0xf9,0x5f]])for(let dir=0;dir<4;dir++){
    const {ram,call,bytes,position}=await machine();
    ram[0xc436]=dir;
    ram.set([...old,104,15],0xc45c);
    ram.set([1,2,3],0xcfe6);
    ram[0xc434]=4;
    ram.set([5,6],0xc43a);
    const expected=old.some(Boolean)?[...old,104,15]:[0x24,0x5f,30|(dir<<6),14];
    for(const arg of [0x9e,0x9f]){
      call(0x1d0d);
      assert.deepEqual(bytes(0xc45c),expected);
      assert.deepEqual(bytes(0xcfe6,3),old.some(Boolean)?[1,2,3]:[4,5,6]);
      ram[0xc434]=7;
      ram.set([arg,13],0xc442);
      call(0x1bdb);
    }
    call(0x28a8);
    const [lo,hi,x,y]=expected;
    assert.deepEqual(position(),[lo,hi,x&63,y,x>>6]);
    assert.deepEqual(bytes(0xc45c),[0,0,x,y]);
    ram[0xc42c]=3;
    call(0x28a8);
    assert.deepEqual(position(),[lo,hi,8,y,x>>6]);
  }
});

test('SM83 0D:00〜FF の表引きと C319 の上位ビット',local,async()=>{
  const {ram,rom,call,reads,bytes,position}=await machine();
  for(let arg=0;arg<256;arg++)for(const savedY of [15,143]){
    ram.set([arg,13],0xc442);
    ram[0xc319]=savedY;
    reads.length=0;
    call(0x1bdb);
    const p=0x4400+arg*4;
    assert.deepEqual(reads,[p,p+1,p+2,p+3]);
    const [lo,hi,x,y]=rom.subarray(6*0x4000+p,6*0x4000+p+4);
    assert.deepEqual(position(),[lo,hi,x&63,y&63,x>>6]);
    assert.deepEqual(bytes(0xc316),[0xf9,0x5f,104,savedY|(y&128)]);
  }
});

test('ビューアーの再戦転送は06 FFの保存位置と分離する',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), values=new Uint8Array(32), bits=new Uint8Array(256);
  const player={address:0x5f24,x:30,y:14,direction:2},saved=[0xf9,0x5f,40,15];
  const steps=[];
  for(const [count,arg,y] of [[0,0x9e,37],[1,0x9f,29]]){
    const path=dialogue(rom,scriptEntry(rom,0,3),values,[count]);
    assert.equal(path.end,'finished');
    assert.ok(path.steps.some(s=>s.bank===11 && s.pc===0x677e));
    const [move]=transfers(rom,path.steps,values,bits,{player,saved});
    assert.deepEqual([move.event.arg,move.address,move.x,move.y,move.direction],[arg,0x5fc9,21,y,1]);
    assert.deepEqual(move.temporaryReturn,player);
    steps.push(...path.steps);
  }
  steps.push({events:[{type:6,arg:255,saved:true}]});
  const [,second,back]=transfers(rom,steps,values,bits,{player,saved});
  assert.deepEqual(second.temporaryReturn,player);
  assert.deepEqual([back.address,back.x,back.y],[0x5ff9,40,15]);
  assert.equal(transfers(rom,steps,values,bits)[1].temporaryReturn,null);
  const copy=rom.slice();
  copy[9*0x4000+0x7d95]=255;
  assert.equal(dialogue(copy,scriptEntry(copy,0,3),values,[0]).end,'exception');
});
