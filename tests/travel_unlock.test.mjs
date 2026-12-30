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

test('SM83 消去前の移動先をドアとテレポートで選択',local,async()=>{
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
  const keys=[],reads=[],writes=[],moves=[],events=[];
  let selection;

  const display=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    if(a===0x5482 && ram[0x2100]===1) return 0xc9; // return after saving menu SP
    if(a===0x5ce2 && ram[0x2100]===1) assert.equal(call.save().sp,bootSP-2);
    if(a===0x1ad9 && ram[0xc443]===6) moves.push(ram[0xc442]);
    if(a===0x391d && ram[0xc443]===0) events.push(ram[0xc442]);
    const bank=ram[0x2100];
    if([0x5eb1,0xa4,0x18,0x1a9,0x1ad,0x191b,0x2d00].includes(a)) return 0xc9;
    if(a===0x1a7) return 0x3e;
    if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
    if(bank===1 && a===0x5caa) selection=[ram[0xc7ca],ram[0xff8c]];
    if(bank===7 && a>=0x6fc0 && a<0x7000) reads.push(a);
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe || display.has(a)) return 0xc9;
    if(a===0x28a1 || skip.has(a)) return 0xc9;

    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000),a.toString(16));
    if(a===0xc302) writes.push(v);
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
  ram[0xc2d9]=67;
  function walk(path){
    for(const k of path){
      ram[0xff89]={L:32,R:16,U:64,D:128}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
  }
  const start=ram.slice(),cpuStart=call.save();
  for(const id of [0xb6,0xba]){
    ram.set(start);
    call.restore(cpuStart);
    moves.length=events.length=reads.length=writes.length=0;
    ram.set([id,6],0xc442);
    call(0x391d);
    call(0x1a43);
    if(id===0xba){
      assert.deepEqual([map(),...position()],[0x6010,23,31]);
      walk('L');
      assert.deepEqual([map(),...position()],[0x5ff9,30,12]);
      assert.deepEqual(moves,[0xb7]);
      assert.deepEqual(writes,[]);
      walk('LLLLLDDDDDDD');
      assert.deepEqual([map(),...position()],[0x6174,24,23]);
      assert.deepEqual(events,[0x31,0x55]);
      assert.deepEqual(writes,[0xe0]);
      walk('D');
      assert.deepEqual([map(),...position()],[0x5ff9,25,20]);
      assert.deepEqual(moves,[0xb7,0xc7]);
    }else{
      assert.deepEqual([map(),...position()],[0x5ff9,40,14]);
      assert.deepEqual(writes,[]);
    }
    const last=id===0xb6?13:14;
    const initial=ram.slice(),base=call.save();
    for(const item of [0x77,0xf3]) for(let n=0;n<=last+1;n++){
      ram.set(initial);
      call.restore(base);
      ram[0xff88]=ram[0x2100]=1;
      ram.set([0x3e,0,0xc3],0xc0e4);
      ram[0xc207]=100;
      ram[0xc20f]=ram[0xcff0]=item;
      const count=rom[0x33e80+item];
      ram[0xc210]=count;
      assert.equal(ram[0xc302],last<<4);
      keys.push(...Array(n).fill(0x10),1);
      selection=null;
      reads.length=writes.length=0;
      call(0x547f);
      assert.equal(ram[0xc7d7]+256*ram[0xc7d8],bootSP-2);
      call(0x5bc6);
      assert.equal(call.save().sp,bootSP);
      const index=Math.min(last,n),entry=0x6fc0+4*index;
      assert.equal(keys.length,0);
      assert.deepEqual(selection,[last+1,index]);
      assert.deepEqual(reads,[entry,entry+1,entry+2,entry+3]);
      assert.deepEqual(writes,[]);
      assert.equal(ram[0xc210],count-1);
      assert.deepEqual([ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0,last<<4,67]);
      assert.equal(map()===0x5ff9,index===14);
      if(index===14) assert.deepEqual(position(),[25,20]);
      if(index===13) assert.deepEqual([map(),...position()],[0x5f24,30,14]);
    }
  }
});

test('状態18をDから上げる候補と、西入口・階段・移動先Eへの外部の指定',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const group=maps.filter(m=>m.address>=0x60a8 && m.address<=0x6174);
  assert.equal(group.length,12);
  const ids=new Set(group.flatMap(m=>m.refs.map(ref=>parseInt(ref.replace(':',''),16))));
  const watched=new Set([0x55,0x8c,0x8e,0x6e,0x6f,0xe1e,0xe1f,0x6ba,0x6b1,0x6c5,0x6c7,0x6b7]);
  const direct=[],calls=[],writes=[];
  for(const map of maps) for(const e of [...map.entries,...map.rows]){
    const id=e.type*256+(e.arg??e.event);
    if(ids.has(id)) assert.ok(group.includes(map));
    if(watched.has(id)) direct.push([map.address,id]);
  }
  assert.deepEqual(direct.sort(([a,b],[c,d])=>a-c||b-d),[
    [0x5ff9,0x55],[0x5ff9,0x8c],[0x5ff9,0x6ba],[0x6010,0x6b7],
    [0x60a8,0x6b1],[0x615a,0x6c5],...Array(3).fill([0x6174,0x6c7]),
    ...Array(3).fill([0x6233,0x8e])
  ]);
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<=0x7ffe;pc++){
    const p=(bank-1)*0x4000+pc,id=pc<=0x7ffd?rom.readUInt16BE(p+1):null;
    if(pc<=0x7ffd && rom[p]===0x19 && (ids.has(id)||watched.has(id))) calls.push([bank,pc,id]);
    if((rom[p+1]&31)===24 && (rom[p]===0x12 || (pc<=0x7ffd && rom[p]===0x14 && (rom[p+2]&15)>=14)))
      writes.push([bank,pc,rom[p]]);
  }
  assert.deepEqual(calls,[
    [11,0x560a,0x6c6],[11,0x5781,0xe1e],[11,0x579b,0xe1f],[11,0x63dd,0x6b7],[11,0x642d,0x6b0]
  ]);
  assert.deepEqual(writes,[[11,0x5606,0x14],[11,0x6539,0x12]]);
});
