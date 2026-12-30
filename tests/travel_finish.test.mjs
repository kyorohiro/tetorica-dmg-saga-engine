import {route40} from './route_40.mjs';
import {route42} from './route_42.mjs';
import {route48} from './route_48.mjs';
import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {route08} from './route_08.mjs';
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

test('SM83 で秘宝36個からレース4枠を経て67個の門までの連続移動を確認',local,async()=>{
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
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const battles=[];
  let entering,terrain,fieldKeys;
  const calls=[],starts=[],partyChanges=[];
  const call=createCpu(a=>{
    // 受付の二択で「はい」。出走時の自動移動は実行する。
    if(entering && a===0x391d && map()===0x5a5e && ram[0xc443]===0xf0 && ram[0xc442]===3)
      starts.push(position());
    if(entering && skipDialogue && [0x14e3,0x4a6,0x1518,0x2d00].includes(a)) return 0xc9;
    if(entering && a===0x1498) return 0;
    if(entering && a>=0x18d5 && a<=0x18d7) return [0x3e,0,0xc9][a-0x18d5];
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
      // 戦闘後の会話表を通常時に戻す。
      ram[0xff89]=fieldKeys;
      assert.equal(ram[0xff8b],0);
    }
    if(a===0x1ad9 || (a===0x391d && ram[0xc443]<=1)) calls.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc442]+256*ram[0xc443]);
    if(a===0x1ad9) transfers.push(256*ram[0xc443]+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || (skipDialogue && dialogue.has(a))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if((a===0xc284 || a===0xc2f6) && v!==ram[a]) partyChanges.push([calls.at(-1),a,v]);
    ram[a]=v;
  },bootSP,0,0);
  // 00:0201 sets SP. Starting at FFFE lets nested calls overwrite scroll state FFC2.
  assert.equal(rom[0x201],0x31);
  assert.equal(rom.readUInt16LE(0x202),bootSP);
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
  // [箱, 01:9F の回数, 乗り物枠 (null は門で停止), 門直前の総数]
  const cases=[[[],0,null,57],[[],1,null,58],[[4],0,null,58],[[7],0,null,58],[[],3,0,59]];
  for(const i of [0,1,2,3]){
    cases.push([[],2,i,59],[[4],1,i,59],[[7],1,i,59],[[4,7],0,i,59]);
  }
  for(const [chests,talks,i,total] of cases){
    starts.length=0;
    entering=false;
    ram.fill(0);ram[0xff44]=0x90;ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
    ram.fill(255,0xc2b9,0xc2d9);
    ram.set(inventory([4,4,5,4,4,4,5,4,0,0,1,0,0,1]),0xc2d9);
    ram.set([232,3],0xc2a2);
    ram[0xc0a9]=38;
    skipDialogue=true;
    calls.length=partyChanges.length=0;
    dialogue.add(0x2d00);
    route40({ram,call,events,inventory});
    assert.deepEqual(battles,[9,0x89,10,0x8a]);
    assert.equal(ram[0xc2f9],0x80);
    assert.equal(ram[0xc2d9],40);
    battles.length=events.length=transfers.length=0;
    route42({ram,call,events,battles,transfers,inventory,after40:true});
    assert.equal(ram[0xc2f9],0x86);
    assert.deepEqual(partyChanges,[[0x193,0xc2f6,0x60],[0x193,0xc284,0xe6],[9,0xc2f6,0],[9,0xc2f6,0x70],[9,0xc284,0xe7],[9,0xc2f6,0]]);
    dialogue.delete(0x2d00);
    route48({ram,call,after42:true});
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory([6,6,6,6,5,6,6,5,0,0,1,0,0,1]));
    route08({ram,call,talks,after48:true,chests});
    assert.deepEqual(battles,[0x88,8,3]);
    const zero=total-49-chests.length;
    const checkInventory=(race,n)=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),
      inventory([zero,...race,n-Number(!chests.includes(4)),n,n,n-Number(!chests.includes(7)),0,1,1,0,0,1]));
    checkInventory([7,7,6],7);
    battles.length=events.length=transfers.length=0;
    entering=true;
    walk('U');
    if(i===null){
      at(0x559f,40,2);
      assert.deepEqual(events,[0x4a]);
      assert.deepEqual(transfers,[]);
      assert.equal(ram[0xc2d9],total);
      continue;
    }
    at(0x61fe,23,29);
    walk('L'+'U'.repeat(10));
    at(0x594e,32,2);
    skipDialogue=false;
    for(let frame=0;frame<1200 && map()===0x594e;frame++){
      const y=position()[1];
      ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
      call(0x1a43);
    }
    ram[0xff89]=0;
    call(0x1a43);
    at(0x5943,20,10);
    assert.equal(ram[0xc2fd],0xa3);
    walk('DDDD'+'L'.repeat(14));
    at(0x5969,16,22);
    walk('U'.repeat(15)+'R'.repeat(7+2*i)+'UU');
    at(0x59e8,5+8*i,11);
    skipDialogue=true;
    walk('A');
    assert.deepEqual(events,[0x4a,4,4,0x32,0x99,0x1c2+i]);
    assert.deepEqual(transfers,[0x61c,0x621,0x61f,0x624,0x62b+3*i]);
    assert.deepEqual(starts[0],[3,55]);
    assert.deepEqual([ram[0xc2ff]&15,ram[0xc305]&15],[i+1,i+1]);
    assert.equal(ram[0xc2a2]+256*ram[0xc2a3],[0,200,400,1000][i]);
    assert.equal(ram[0xc2d9],59);
    entering=false;
    events.length=transfers.length=0;
    function run(path){
      for(const part of path.match(/[UDLR]\d+/g)) walk(part[0].repeat(Number(part.slice(1))));
    }
    at(0x5a5e,8,55);
    run('U3R26U1R1U7L1U1L4U1L1U5R28');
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
    assert.deepEqual(events,[0x1c9,0x1ca,0x1cb,0x1cc,0x50]);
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
    checkInventory(race,7);

    const resetTrace=()=>{calls.length=battles.length=0;};
    resetTrace();
    reach67({ram,call,walk,pos:()=>[map(),...position()],calls,battles,resetTrace,previousMember:0xe7});
    assert.deepEqual(partyChanges.slice(6),[
      [0x1d8,0xc2f6,0x80],[0x1d8,0xc284,0xe8],[0x1d5,0xc2f6,0],
      [0x77,0xc2f6,0x80],[0x41,0xc2f6,0],[0x78,0xc2f6,0x90],
      [0x78,0xc284,0xe9],[0x1d4,0xc2f6,0],
    ]);
    checkInventory(race,8);
  }
});
