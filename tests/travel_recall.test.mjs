import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

import {scriptEntry} from '../docs/viewer/movement.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 行き先6・7・Bから歩いて06:FFで戻る',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);

  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const moves=[];
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x2d00]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(pc===0x1ad9) moves.push([r[0xc443]*256+r[0xc442],...position()]);
    if(pc===0x3844 || pc===0x3887) return 0;
    if(pc===0x2cbe || dialogue.has(a)) return 0xc9;
    if(a===0x28a1 || skip.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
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
  const initial=ram.slice(),base=call.save();
  function enter(id){
    moves.length=0;
    ram.set(initial);call.restore(base);
    ram.set([id,6],0xc442);
    call(0x391d);
    call(0x1a43);
  }
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
  }
  const saved=()=>Array.from(ram.slice(0xc316,0xc31a));
  for(const id of [6,7,11]){
    const b=id===11;
    enter(0xb6);
    ram.set([0x60+id,0],0xc442);
    call(0x391d);call(0x1a43);
    const first=saved();
    const path=b?'D'.repeat(11)+'LD'+'L'.repeat(6)+'U'
      :(id===6?'D'.repeat(6):'U'.repeat(8))+'L'.repeat(10)+'U';
    walk(path);
    const second=saved();
    assert.deepEqual([map(),...position()],b?[0x5c75,32,39]:[0x501b,10,26]);
    walk('D');
    assert.deepEqual(first,[0xf9,0x5f,104,15]);
    assert.deepEqual(second,b?[0x1b,0x5b,20,40]:[0xdf,0x4f,26,25]);
    assert.deepEqual(saved(),second);
    assert.deepEqual(moves,b?[[0x668,20,39],[0x6ff,32,40]]:[[0x585,26,24],[0x6ff,10,27]]);
    assert.deepEqual([map(),...position()],b?[0x5b1b,20,40]:[0x4fdf,26,25]);
    assert.deepEqual([ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0,0xd0,67]);
  }
});

test('06:FFの直接指定、会話の入口と行き先0〜Dの配置',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const candidates=new Set([0x6ff,0x139,0x1a5,0x3f,0xac,0x1f,0x20,0x21,0x22,0x23,0x24]);
  const entries=[];
  for(let id=0;id<1024;id++){
    const {bank,pc}=scriptEntry(rom,id>>8,id&255);
    if([[10,0x4954,0x4957],[10,0x6006,0x6085],[11,0x536a,0x538a],
      [11,0x6804,0x6807],[11,0x49d3,0x4a05]].some(([b,start,end])=>bank===b && pc>=start && pc<=end))
      entries.push(id);
  }
  assert.deepEqual(entries,[0x1f,0x20,0x21,0x22,0x23,0x24,0x3f,0xac,0x139,0x1a5]);
  const calls=[];
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<=0x7ffd;pc++){
    const p=(bank-1)*0x4000+pc,id=rom.readUInt16BE(p+1);
    if(rom[p]===0x19 && candidates.has(id)) calls.push([bank,pc,id]);
  }
  assert.deepEqual(calls,[
    [10,0x4957,0x6ff],[10,0x6085,0x6ff],
    ...Array.from({length:6},(_,i)=>[11,0x49d8+9*i,0xac]),
    [11,0x536d,0x6ff],[11,0x538a,0x6ff],[11,0x6807,0x6ff]
  ]);
  const targets=maps.filter(m=>m.refs.some(ref=>/^0E:1[0-9A-D]$/.test(ref)));
  assert.equal(targets.length,10);
  const locations=[];
  for(const m of maps) for(const e of [...m.entries,...m.rows]){
    const id=e.type*256+(e.event??e.arg);
    if(!candidates.has(id)) continue;
    assert.ok(!targets.includes(m));
    if(id!==0x6ff) locations.push([m.address,id]);
  }
  assert.deepEqual(locations,[
    [0x4bd4,0x139],...Array.from({length:6},(_,i)=>[0x4f5a+18*i,0x1f+i]),
    [0x5671,0x1a5],[0x5c45,0x3f]
  ]);
});

test('SM83 通常転送537件が以前の復帰位置を更新する',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a],
    (a,v)=>{assert.ok(a>=0xc000 || a===0x2100);ram[a]=v;},bootSP,0,0);
  const base=call.save();
  let count=0;
  for(const m of inventory(rom.subarray(0x1c000,0x20000),{include0E:true})) for(const ref of m.refs){
    const [type,id]=ref.split(':').map(v=>parseInt(v,16));
    const entry=0x18000+({5:0x4000,6:0x4400,14:0x6f80}[type])+4*id;
    call.restore(base);
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xf9,0x5f,104,15],0xc316);
    ram.set([0xdf,0x4f],0xc2a5);
    ram.set([21,20,80,64],0xc42c);
    ram[0xc436]=1;
    ram.set([id,type],0xc442);
    call(0x1bf0);
    assert.equal(ram[0xc2a5]+256*ram[0xc2a6],m.address,ref);
    assert.deepEqual(Array.from(ram.slice(0xc316,0xc31a)),[0xdf,0x4f,26,25|(rom[entry+3]&128)],ref);
    count++;
  }
  assert.equal(count,537);
});
