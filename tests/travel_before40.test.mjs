import {bootSP} from './sm83_stack.mjs';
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

test('SM83 で状態06の4戦をつなぎ秘宝36個から40個で00:48の門を通過',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[], changes=[], gains=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const battles=[];
  let terrain,fieldKeys;
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x190f){
      battles.push(ram[0xc7f3]);
      return 0xc9;
    }
    const bank=ram[0x2100];
    if(bank===13){
      // 戦闘の結果判定だけを実行し、敵全滅・味方生存とする。
      if(a===0x4000){
        terrain=ram.slice(0xd000,0xe000);
        ram.fill(0,0xd000,0xd800);
        ram[0xd001]=1;
        ram[0xd50a]=255;
      }
      if(a>=0x4000 && a<=0x4002) return [0xc3,0x17,0x42][a-0x4000];
      if(a===0x4157){fieldKeys=ram[0xff89];ram[0xff89]=2;}
      if([0x20,0x550,0x437e,0x1915].includes(a)) return 0xc9;
    }
    if(a===0xf10){
      assert.equal(ram[0xc763],0);
      ram.set(terrain,0xd000);
      terrain=null;
      // 入力を戻し、通常会話に復帰したことを確認する。
      ram[0xff89]=fieldKeys;
      assert.equal(ram[0xff8b],0);
    }
    if(a===0x1ad9) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xc2f9) changes.push(v>>4);
    if(a>=0xc2da && a<0xc2ea && !(a&1)) gains.push([(a-0xc2da)/2,v,battles.length]);
    ram[a]=v;
  },bootSP,0,0);
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const y=()=>(ram[0xc42d]+4)&255;
  const at=(id,x,row)=>assert.deepEqual([map(),ram[0xc42c]+5,y()],[id,x,row]);
  function walk(path){
    for(const part of path.match(/[UDLR]\d+/g)){
      for(let n=0;n<Number(part.slice(1));n++){
        ram[0xff89]={U:64,D:128,L:32,R:16}[part[0]];
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        call(0x1a43);
      }
    }
  }
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  const initial=call.save();
  for(const state of [0,1,2,3,4]){
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=changes.length=gains.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set([0,0xc8],0xc779);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    ram[0xc2f9]=state<<4;
    const counts=[4,4,5,4,4,4,5,4,0,0,1,0,0,1];
    ram.set(inventory(counts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0x4e,5],0xc442);
    call(0x391d);

    function talk(id,after,relic){
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      assert.equal(events.at(-1),id);
      assert.equal(ram[0xc2f9]>>4,after);
      if(relic!=null) counts[relic]++;
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    }
    at(0x54a2,10,10);
    walk('L1D5R3D1R2U2');
    if(state===4){
      at(0x54a2,14,14);
      assert.equal(ram[0xc600]&128,128);
      walk('U2');
    }else{
      at(0x54a2,14,15);
      talk(0x194,4,0);
      walk('U3');
    }
    at(0x547f,14,14);
    talk(0x193,5);
    walk('U5');
    at(0x547f,14,10);
    talk(0x192,6,1);
    walk('U2');
    at(0x5463,10,5);
    walk('U2L3D1L2U2');
    at(0x5463,5,3);
    talk(0x191,7,3);
    walk('U2');
    at(0x5458,26,28);
    walk('L1D6R6D1R1D4');
    at(0x5444,38,21);
    walk('L2U1L3U7L4U4L1U1');
    at(0x5444,28,9);
    talk(0x190,8,4);
    walk('U1');
    at(0x5321,32,61);
    walk('U59');
    at(0x5321,32,2);
    walk('D2R6U1R1U1R1U1');
    at(0x61fe,32,20);
    const omit=Number(state===4);
    assert.deepEqual(events,[0x194,0x193,0x192,0x191,0x190,0x32,4,4,4,4,0x48].slice(omit));
    assert.deepEqual(changes,[4,5,6,7,8].slice(omit));
    assert.deepEqual(transfers,[0x5e2,0x5de,0x5da,0x5d7,0x5e6,0x5e9]);
    assert.deepEqual(battles,[9,0x89,10,0x8a].slice(omit));
    assert.deepEqual(gains,[0,1,3,4].slice(omit).map((id,i)=>[id,5,i+1]));
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    assert.equal(ram[0xc2d9],40-omit);
    assert.equal(ram[0xc2fd],0xff);
    assert.ok(ram.slice(0xc2b9,0xc2d9).every(v=>v===255));
    assert.equal(ram[0xc2f9],0x80);
  }
});
