import {reach67} from './travel_to67.mjs';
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

test('SM83 でレース4枠の完走と67個の門までの連続移動を確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let skipDialogue=false;
  const dialogue=new Set([0x1b66,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const battles=[];
  let terrain,fieldKeys,afterRace;
  const calls=[];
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
      if(afterRace && a===0x4157){fieldKeys=ram[0xff89];ram[0xff89]=2;}
      if(!afterRace && a===0x4152) return 0xc9;
      if([0x20,0x550,0x437e,0x1915].includes(a)) return 0xc9;
    }
    if(a===0xf10){
      assert.equal(ram[0xc763],0);
      ram.set(terrain,0xd000);
      terrain=null;
      // 戦闘後の会話表を通常時に戻す。
      if(afterRace) ram[0xff89]=fieldKeys;
      else ram[0xff8b]=0;
    }
    if(a===0x1ad9 || (a===0x391d && ram[0xc443]<=1)) calls.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc442]);
    if(a===0x1ad9) transfers.push(256*ram[0xc443]+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || (skipDialogue && dialogue.has(a) && (!afterRace || a!==0x1b66))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },0xfffe,0,0);
  const initial=call.save();
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    call(0x1a43);
  }
  function walk(path){
    for(const k of path) step({U:64,D:128,L:32,R:16,A:1}[k]);
  }
  const at=(id,x,y)=>assert.deepEqual([map(),...position()],[id,x,y]);
  for(let i=0;i<4;i++){
    afterRace=false;
    skipDialogue=false;
    ram.fill(0);ram[0xff44]=0x90;ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set([0,0xc8],0xc779);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xa3;
    const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
    ram.set(inventory([8,7,7,6,7,7,7,7,0,1,1,0,0,1]),0xc2d9);
    ram.set([232,3],0xc2a2);
    ram[0xc0a9]=38;
    ram.set([0x4e,0x59],0xc2a5);
    ram[0xc2ff]=ram[0xc305]=i+1;
    ram.set([0x2d,6],0xc442);
    call(0x391d);
    skipDialogue=true;
    function run(path){
      for(const part of path.match(/[UDLR]\d+/g)) walk(part[0].repeat(Number(part.slice(1))));
    }
    at(0x5a5e,3,55);
    run('U3R31U1R1U7L1U1L4U1L1U5R28');
    at(0x5a89,6,58);
    assert.equal(ram[0xc2d9],59+Math.max(0,1-i));
    run('U1R38U51');
    at(0x5ab7,51,56);
    assert.equal(ram[0xc2d9],59+Math.max(0,2-i));
    run('U29L1U1L1U1L2U1L2U1L2U1L2U1L2U1L33');
    at(0x5ae5,56,10);
    assert.equal(ram[0xc2d9],62-i);
    run('D2L20D5L20D3R15');
    at(0x5ae5,31,20);
    assert.equal(ram[0xc2d9],63);
    run('D36');
    at(0x5969,16,22);
    assert.deepEqual(events,[0xc9,0xca,0xcb,0xcc,0x50]);
    assert.deepEqual(battles,[6,0x86,7,0x87].slice(i));
    assert.equal(ram[0xc2d9],63);
    assert.deepEqual([ram[0xc2fa]>>4,ram[0xc2ff]&15,ram[0xc300],ram[0xc301],ram[0xc305]&15],[11,0,0,0,0]);
    events.length=0;
    skipDialogue=false;
    walk('D');
    at(0x5943,6,15);
    walk('RUUUUU'+'R'.repeat(13)+'U');
    at(0x594e,32,61);

    ram[0xff89]=64;
    for(let n=0;n<1300 && position()[1]>2;n++) call(0x1a43);
    ram[0xff89]=0;
    for(let n=0;n<16;n++) call(0x1a43);
    at(0x594e,32,2);
    walk('DDRRRRRRURUR');
    at(0x594e,40,2);
    skipDialogue=true;
    ram[0xff89]=64;
    call(0x1a43);
    ram[0xff89]=0;
    call(0x1a43);
    assert.deepEqual(events,[0x32,4,4,0x4b]);
    assert.deepEqual(transfers,[0x625,0x61e,0x622]);
    assert.equal(ram[0xc2d9],63);
    at(0x61fe,19,22);
    const race=[[8,8,8],[9,8,7],[8,9,7],[8,8,8]][i];
    const check=n=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory([8,...race,n,n,n,n,0,1,1,0,0,1]));
    check(7);
    afterRace=true;
    const resetTrace=()=>{calls.length=battles.length=0;};
    resetTrace();
    reach67({ram,call,walk,pos:()=>[map(),...position()],calls,battles,resetTrace});
    check(8);
  }
});
