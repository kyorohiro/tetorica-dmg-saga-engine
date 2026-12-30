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

test('SM83 で三つの門の通過と南行きを確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let gate=false;
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  const call=createCpu(a=>{
    if(a===0x391d && ram[0xc443]===0) events.push(ram[0xc442]);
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
  const links=[
    [0x559f,59,0x61c,23,29,'LUUUUUUUUUU',0x621,0x619,0x64fb,58,30],
    [0x594e,63,0x622,19,22,'DDLDDDL',0x63e,0x61f,0x5943,20,10],
    [0x5b30,67,0x63f,15,31,'RDRDDRDRRRR',0x685,0x63c,0x5b1b,16,12],
  ];
  function walk(path){
    for(const k of path) step({U:64,D:128,L:32,R:16}[k]);
  }
  for(const count of [58,59,62,63,66,67]){
    ram.fill(0);
    call.restore(initial);
    events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xef;
    ram[0xc2d9]=count;
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0x1b,6],0xc442);
    call(0x391d);
    for(const [i,[id,min,exit,x,y,path,next,south,world,sx,sy]] of links.entries()){
      assert.deepEqual([map(),...position()],[id,32,2]);
      const state=call.save(), memory=ram.slice(), n=transfers.length;
      walk('DDRRRRRRURUR');
      assert.deepEqual([map(),...position()],[id,40,2]);
      gate=true;
      ram[0xff89]=64;
      call(0x1a43);
      ram[0xff89]=0;
      if(count>=min) call(0x1a43);
      gate=false;
      assert.deepEqual(events,[0x4a,0x4b,0x4c].slice(0,i+1));
      assert.deepEqual([ram[0xc2d9],ram[0xc2fe]>>4],[count,0]);
      if(count>=min){
        assert.deepEqual([map(),...position(),transfers.at(-1)],[0x61fe,x,y,exit]);
        walk(path);
        assert.deepEqual(transfers.slice(n),[exit,next]);
        assert.deepEqual([map(),...position()],[links[i+1]?.[0]??0x5f09,32,2]);
        continue;
      }
      assert.deepEqual([map(),...position(),transfers.length],[id,40,2,n]);
      // 同じ入口から南へ分岐する。門で断られた後の移動とは別に検査。
      call.restore(state);
      ram.set(memory);
      events.pop();
      for(let frame=0;frame<1200 && map()===id;frame++){
        const y=position()[1];
        ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
        call(0x1a43);
      }
      assert.deepEqual(events.slice(i),[4,4,0x32,0x98+i]);
      assert.deepEqual(transfers.slice(n),[south]);
      assert.deepEqual([map(),...position(),ram[0xc2fd],ram[0xc2d9]],[world,sx,sy,0x93+i*16,count]);
      break;
    }
  }
});
