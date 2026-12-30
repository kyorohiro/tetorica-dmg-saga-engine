import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {drawTiles,commands} from '../docs/viewer/terrain.mjs';
import {baseline,inventory,exits,transfers,flagCount} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 消去前の 06:35 と戦闘80への別の入口',local,async()=>{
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
  const display=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(exploring && (pc===0x1ad9 || (pc===0x391d && !r[0xc443]))) throw stop;
    if(pc===0x3844 || pc===0x3887) return 0;
    if(pc===0x2cbe || display.has(a)) return 0xc9;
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
  ram[0xc2fd]=0xe3;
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

  for(const [id,address,x,y,count,events] of [
    [0x35,0x628c,10,57,10,[0x636]],
    [0x4c,0x628c,10,7,30,[0x64e]],
    [0x4e,0x6233,32,11,1,[]],
    [0xbf,0x6233,32,40,7,[4]],
    [0xca,0x6233,32,51,312,[0x6c4]]
  ]){
    enter(id);
    const origin=map();
    assert.deepEqual([origin,...position()],[address,x,y]);
    exploring=true;
    const seen=new Map(),ends=new Map();
    function add(){
      assert.equal(map(),origin);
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

    assert.deepEqual([seen.size,[...ends.keys()]],[count,events]);
    if(address===0x628c){
      const ys=[...seen.keys()].map(k=>Number(k.split(',')[1]));
      assert.deepEqual([Math.min(...ys),Math.max(...ys)],id===0x35?[55,58]:[7,17]);
    }
    if(id===0x4e || id===0xca){
      const target=seen.get(id===0x4e?'32,11':'32,13');
      ram.set(target.memory);
      call.restore(target.cpu);
      walk('U');
      ram[0xff89]=1;
      assert.throws(()=>call(0x1a43),e=>e===stop);
      assert.deepEqual([ram[0xc443],ram[0xc442],ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[0,0x8e,0,0xd0,67]);
    }
  }
});

test('06:C7 の帰路と 06:C6 の手前の状態18更新',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  const town=maps.find(m=>m.address===0x6174);
  assert.deepEqual(town.refs,['06:C6']);
  function sources(type,id){
    return maps.flatMap(m=>[...m.entries,...m.rows]
      .filter(e=>e.type===type && (e.arg??e.event)===id).map(e=>[m.address,e.pc]));
  }
  assert.deepEqual(sources(6,0xc6),[]);
  assert.deepEqual(sources(6,0xc7),[0x6181,0x6183,0x6185].map(pc=>[town.address,pc]));
  assert.deepEqual(sources(0,0x55),[[0x5ff9,0x600a]]);
  assert.deepEqual(sources(6,0x4e),[[0x628c,0x6293]]);
  assert.deepEqual(sources(6,0x4c),[[0x6233,0x6238]]);
  const state=new Uint8Array(32);
  state[11]=1;
  state[24]=13;
  const {steps}=dialogue(rom,scriptEntry(rom,0,0x55),state,[]);
  const moves=transfers(rom,steps,state,new Uint8Array(flagCount));
  assert.deepEqual(moves.map(m=>[m.event.type,m.event.arg,m.address,m.x,m.y,m.values[24]]),
    [[6,0xc6,town.address,24,23,14]]);
  const cells=drawTiles(commands(rom,town.address),moves[0].values,rom);
  assert.deepEqual(exits(town,cells).filter(e=>e.entry?.arg===0xc7).map(e=>[e.x,e.y]),
    [[23,24],[24,24],[25,24]]);
  // 命令境界を仮定せず、転送の候補を拾う。
  const hits=[];
  for(const bank of [10,11,15]) for(let pc=0x4000;pc<0x7fff;pc++){
    const p=(bank-1)*0x4000+pc;
    if(rom[p]===6 && [0xc6,0xc7,0x4e,0x4c].includes(rom[p+1])) hits.push([bank,pc,rom[p+1]]);
  }
  assert.deepEqual(hits,[[11,0x560b,0xc6],[15,0x4f1c,0xc6]]);
  const pc=rom.readUInt16LE(0x3c270+2*0xa8);
  const text=dialogue(rom,{kind:'script',bank:15,pc},state,[]);
  assert.equal(text.steps.find(s=>s.pc===0x4f1c).op,6);
  assert.ok(text.steps.find(s=>s.pc===0x4f1d).run.length>0);
  assert.ok(!text.steps.some(s=>s.events));
});
