import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline} from '../docs/viewer/maps.mjs';

import {dialogue} from '../docs/viewer/dialogue.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 状態10が0のまま南と西から06:AAへ向かう',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const stop=Error(),events=[],steps=[],moves=[];

  const display=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    if(a===0x1ad9 && ram[0xc443]===6) moves.push(ram[0xc442]);
    if(a===0x391d && !ram[0xc443]) events.push(ram[0xc442]);
    if(a===0x710 && ram[0x2100]===11){
      const pc=ram[0xffa2]+256*ram[0xffa3];
      steps.push(pc);
      if(pc===0x602c) throw stop;
    }
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe || display.has(a)) return 0xc9;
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
  ram[0xc0a9]=38;
  ram[0xc2fd]=0xe3;
  const initial=ram.slice(),base=call.save();
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    assert.equal(ram[0xc43d],0);
    call(0x1a43);
  }
  for(const id of [0xa8,0xba]) for(let n=0;n<16;n++) for(const count of [0,1,67]){
    const south=id===0xa8;
    ram.set(initial);
    call.restore(base);
    events.length=steps.length=moves.length=0;
    ram[0xc2fc]=n<<4;
    ram[0xc2d9]=count;
    ram.set([id,6],0xc442);
    call(0x391d);
    assert.equal(map(),0x6010);
    if(!south) for(let i=0;i<9;i++) step(16);
    try{
      for(let i=0;i<(south?12:2);i++) step(64);
      if(position()[1]===29) step(1);
    } catch(e){
      if(e!==stop) throw e;
    }
    const label=JSON.stringify({id,n,count});
    const gate=n>=(south?3:2),pass=gate && count>0;
    const expected=south?[0x85]:[];
    if(gate) expected.push(0x4d);
    if(pass) expected.push(0x32);
    assert.deepEqual(events,expected,label);
    assert.deepEqual(moves,pass?[0xaa]:[],label);
    assert.deepEqual([map(),...position()],pass?[0x6097,32,61]:
      [0x6010,32,gate?29:south?36:31],label);
    if(south) assert.deepEqual(steps.slice(0,2),[0x6025,gate?0x6028:0x602c],label);
    if(gate) assert.equal(steps[steps.indexOf(0x546a)+1],pass?0x5470:0x546c,label);
    assert.deepEqual([ram[0xc2fc],ram[0xc2fe],ram[0xc302],ram[0xc2d9]],[n<<4,0,0xd0,count],label);
  }
});

test('状態0Cを更新し得る会話命令と画面ヘッダーの区別',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const candidates=[];
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<0x7fff;pc++){
    const p=(bank-1)*0x4000+pc;
    if([0x12,0x13,0x14].includes(rom[p]) && (rom[p+1]&31)===12)
      candidates.push([bank,pc,rom[p],rom[p]===0x14?rom[p+2]&15:null]);
  }
  assert.deepEqual(candidates,[
    [11,0x6153,0x12,null],[11,0x6291,0x12,null],[11,0x63db,0x12,null],
    [11,0x63f6,0x14,4],[11,0x6902,0x13,null],[11,0x7a14,0x12,null],[15,0x7c40,0x14,0]
  ]);
  const writes=[];
  for(const id of [0x85,0x86]){
    const result=dialogue(rom,scriptEntry(rom,0,id),new Uint8Array(32),[0]);
    assert.equal(result.end,'finished');
    for(const s of result.steps) if(s.id===12 && s.after!=null) writes.push([id,s.bank,s.pc,s.after]);
  }
  assert.deepEqual(writes,[[0x85,11,0x6153,1],[0x85,11,0x6291,2],[0x85,11,0x63db,3],[0x86,11,0x63f6,4]]);
  const screen=rom.readUInt16LE(0x28000+0x70a0+2*0x2f);
  assert.equal(screen,0x7a12);
  assert.equal(screen+2,0x7a14);
  assert.equal(rom[0x28000+screen+4],0x2e);
});
