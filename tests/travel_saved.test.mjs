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

test('SM83 消去前に00:60〜6Dから06:FFで戻る',local,async()=>{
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
  let exploring=false; const stop=Error();
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x2d00]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(exploring && (pc===0x1ad9 || (pc===0x391d && !r[0xc443] && r[0xc442]!==0x31))) throw stop;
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
    exploring=false;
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
  function search(){
    exploring=true;
    const seen=new Map(),ends=new Map();
    function add(){
      const key=position().join(',');
      if(!seen.has(key)) seen.set(key,{cpu:call.save(),memory:ram.slice()});
    }
    add();
    for(const item of seen.values()) for(const k of 'UDLR'){
      ram.set(item.memory);
      call.restore(item.cpu);
      try { walk(k);add(); }
      catch(e){
        if(e!==stop) throw e;
        ends.set(ram[0xc443]*256+ram[0xc442],position());
      }
    }
    exploring=false;
    return {seen,ends};
  }
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const saved=()=>Array.from(ram.slice(0xc316,0xc31a));
  for(const id of [0xb6,0xa8]){
    enter(id);
    const origin=map(),{seen}=search();
    assert.equal(seen.size,id===0xb6?10:5);
    for(const item of seen.values()) for(let i=0;i<14;i++){
      ram.set(item.memory);
      call.restore(item.cpu);
      const [x,y]=position(),dir=ram[0xc436];
      ram.set([0x60+i,0],0xc442);
      call(0x391d);
      call(0x1a43);
      const record=0x1efc0+4*i;
      assert.equal(map(),rom.readUInt16LE(record));
      assert.ok(!maps.find(m=>m.address===map()).entries.some(e=>e.saved));
      const expected=[origin&255,origin>>8,x|((dir^1)<<6),(y+1)|(rom[record+3]&128)];
      assert.deepEqual(saved(),expected);
      ram.set([255,6],0xc442);
      call(0x391d);
      assert.deepEqual(saved(),expected);
      assert.deepEqual([map(),...position()],[origin,x,y+1]);
      call(0x1a43);
      assert.deepEqual([ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0,0xd0,67]);
      const bridge=id===0xb6 || y===41;
      assert.equal(map(),bridge?0x5ff9:0x6010);
      const result=search();
      assert.equal(result.seen.size,bridge?(y===14?11:10):5);
      assert.deepEqual([...result.ends.keys()].sort((a,b)=>a-b),bridge?[0x6a8,0x6bb]:[0x85,0x6a9]);
    }
  }
  // 実際の往復では、別の出口を使うたびに保存位置が替わる。
  enter(0xb6);
  for(const [path,target,record] of [
    ['LLLLLLLLUU',[0x6010,32,41],[0xf9,0x5f,32,13]],
    ['D',[0x5ff9,32,13],[0x10,0x60,96,43]],
    ['DRRRRRRRRU',[0x607e,32,61],[0xf9,0x5f,40,14]]
  ]){
    walk(path);
    assert.deepEqual([map(),...position()],target);
    assert.deepEqual(saved(),record);
  }
  // 06:AC 側は行き先Dだけで比較する。
  enter(0xac);
  const {seen}=search(),extra=[];
  assert.equal(seen.size,26);
  for(const item of seen.values()){
    ram.set(item.memory);call.restore(item.cpu);
    const start=position();
    ram.set([0x6d,0],0xc442);
    call(0x391d);
    call(0x1a43);
    ram.set([255,6],0xc442);
    call(0x391d);
    call(0x1a43);
    assert.deepEqual([map(),...position()],[0x61fe,start[0],start[1]+1]);
    assert.deepEqual([ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0,0xd0,67]);
    const result=search();
    const wider=result.seen.size===129;
    if(wider) extra.push(start);
    else assert.equal(result.seen.size,26);
    assert.deepEqual([...result.ends.keys()].sort((a,b)=>a-b),wider?[0x543,0x565,0x68f,0x6ad]:[0x68f,0x6ad]);
  }
  assert.deepEqual(extra.sort(([a],[b])=>a-b),[
    [22,43],[23,43],[24,43],[25,43],[26,43],[27,42],[28,42],[29,42],[30,41],[31,41],[32,40]
  ]);
});
