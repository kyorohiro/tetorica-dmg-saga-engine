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

test('SM83 秘宝消去前の 07:61FE 全入口から 00:5C と 06:AF を探す',local,async()=>{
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
  const stop=Error(),transfers=[];
  let exploring=false;
  const display=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    if(a===0x710 && ram[0x2100]===11){
      const pc=ram[0xffa2]+256*ram[0xffa3];
      if(rom[0x28000+pc]===0x19) transfers.push([pc,rom.readUInt16BE(0x28001+pc)]);
    }
    if(exploring && (a===0x1ad9 || (a===0x391d && ram[0xc443]===0))) throw stop;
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
  ram[0xc2d9]=67;
  const initial=ram.slice(),base=call.save();
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const refs=maps.find(m=>m.address===0x61fe).refs;
  assert.equal(refs.length,25);
  const found=[];
  for(const ref of refs){
    exploring=false;
    ram.set(initial);
    call.restore(base);
    ram[0xc2fd]=0xe3;
    const [type,id]=ref.split(':').map(v=>parseInt(v,16));
    ram.set([id,type],0xc442);
    call(0x391d);
    call(0x1a43);
    exploring=true;
    const seen=new Map(),ends=new Map();
    function add(){
      assert.equal(map(),0x61fe,ref);
      const key=position().join(',');
      if(!seen.has(key)) seen.set(key,{cpu:call.save(),memory:ram.slice()});
    }
    function step(key){
      ram[0xff89]=key;
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
    add();
    for(const saved of seen.values()) for(const key of [16,32,64,128]){
      ram.set(saved.memory);
      call.restore(saved.cpu);
      try {
        step(key);
        add();
      } catch(e){
        if(e!==stop) throw e;
        const event=ram[0xc443]*256+ram[0xc442];
        ends.set(event,position());
        // 会話の手前から同じ方向入力を再実行して、転送後まで進める。
        if(event===0x5c){
          exploring=false;
          ram.set(saved.memory);
          call.restore(saved.cpu);
          transfers.length=0;
          step(key);
          assert.deepEqual(transfers[0],[0x5690,0x6ca],ref);
          assert.deepEqual([map(),...position()],[0x6233,32,51],ref);
          assert.deepEqual([ram[0xc2fb],ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[1,0,0xd0,67],ref);
          exploring=true;
        }
      }
    }
    assert.equal(ends.size,2,ref);
    if(ends.has(0x5c) || ends.has(0x6af)){
      assert.deepEqual(ends,new Map([[0x5c,[32,33]],[0x6af,[33,37]]]));
      assert.equal(seen.size,63,ref);
      found.push(ref);
    }
  }
  assert.deepEqual(found,['06:AE','06:C4','0E:1F']);
});

test('07:6233 と 06:BF 側の地図群への直接指定',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const group=maps.filter(m=>m.address>=0x628c && m.address<=0x634c);
  assert.equal(group.length,9);
  const ids=new Set(group.flatMap(m=>m.refs.map(ref=>parseInt(ref.replace(':',''),16))));
  const target=maps.find(m=>m.address===0x6233);
  assert.deepEqual(target.refs,['06:4E','06:BF','06:CA']);
  assert.deepEqual(maps.find(m=>m.address===0x6097).refs,["06:AA","06:AF"]);
  const incoming=[],other=[];
  const watch=new Set([0x90,0x91,0x5c,0x9e,0x64e,0x6bf,0x6ca,0x6ae,0x6c4,0x6aa,0x6af]);
  for(const m of maps) for(const e of [...m.entries,...m.rows]){
    const id=e.type*256+(e.arg??e.event);
    if(ids.has(id) && !group.includes(m)) incoming.push([m.address,id]);
    if(watch.has(id)) other.push([m.address,id]);
  }
  assert.deepEqual(incoming,[[0x6233,0x64c],[0x6233,0x64d]]);
  assert.deepEqual(other,[
    [0x6010,0x6aa],[0x6097,0x9e],[0x61fe,0x5c],[0x61fe,0x6af],
    ...Array(3).fill([0x6233,0x6c4]),[0x628c,0x64e],
    ...Array(3).fill([0x6330,0x90]),[0x634c,0x6bf],[0x634c,0x91],
  ]);
  const hits=[];
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<=0x7ffd;pc++){
    const p=(bank-1)*0x4000+pc,id=rom.readUInt16BE(p+1);
    if(rom[p]===0x19 && (ids.has(id)||watch.has(id))) hits.push([bank,pc,id]);
  }
  assert.deepEqual(hits,[[11,0x5690,0x6ca],[11,0x66cf,0x5b7],[11,0x66d8,0x5b3],[11,0x673a,0x6ae]]);
});
