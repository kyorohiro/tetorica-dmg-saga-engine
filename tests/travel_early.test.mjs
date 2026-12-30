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

test('SM83 秘宝消去前の入口と 07:616D への経路',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const battles=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  let terrain,exploring=false; const stop=Error();
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(exploring && (pc===0x1ad9 || (pc===0x391d && !r[0xc443] && r[0xc442]!==0x31))) throw stop;
    if(pc===0x3844 || pc===0x3887) return 0;
    if(pc===0x2cbe || dialogue.has(a)) return 0xc9;
    if(pc===0x190f){
      battles.push(r[0xc7f3]);
      return 0xc9;
    }
    const bank=r[0x2100];
    if(bank===13){
      // 戦闘の結果判定だけを実行し、敵全滅・味方生存とする。
      if(pc===0x4000){
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157) r[0xff89]=2;
      if([0x20,0x550,0x437e,0x1915].includes(pc)) return 0xc9;
    }
    if(pc===0xf10){
      assert.equal(r[0xc763],0);
      r.set(terrain,0xd000);
      terrain=null;
    }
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
  function enter(id,type=6,n=0){
    exploring=false;
    ram.set(initial);call.restore(base);
    ram[0xc2fc]=n<<4;
    ram.set([id,type],0xc442);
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
  for(const id of [0xb6,0xa9,0xb7,0xc7,0x1e,0xb1,0xc5,0xa8]){
    enter(id,id===0x1e?14:6);
    const origin=map();
    assert.equal(origin,id===0xa8?0x6010:0x5ff9);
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
    const expected=id===0xa8 ? [5,[[0x85,[32,36]],[0x6a9,[32,42]]]]
      : [0xb6,0xa9].includes(id) ? [10,[[0x6a8,[32,12]],[0x6bb,[40,13]]]]
      : [235,[[0x55,[25,19]],[0x8c,[32,28]],[0x6ba,[31,12]]]];
    assert.deepEqual([seen.size,[...ends].sort(([a],[b])=>a-b)],expected);
  }
  function pressA(){
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
  }
  for(let n=0;n<=3;n++){
    battles.length=0;
    if(n===0){
      enter(0x1e,14);
      walk('DDDDRRRDDDDRRRR');
      assert.deepEqual([map(),...position()],[0x60a8,11,2]);
      for(const [path,address,x,y] of [
        ['DDDDLLLLDLDLDLDDDDRRURRRRRDDDDDDLLLUU',0x60bf,21,14],
        ['UUUUURRRRRRRRUUUUULLULLUU',0x60d2,11,31],
        ['UUUUUUUUURRRRRUUUUUUUURURRRRRRRRDDDDDLLDDDDDLLLLLUU',0x60dd,17,24],
        ['UUUUULULUUUUUUUUUU',0x60f0,22,28],
        ['UUUUUUUUUUUUULLLLUUUUUUUUUUUUUU',0x6103,20,9],
        ['UULLLLLLLLLULULLUUUU',0x6116,20,25],
        ['UUUUUUUUUUUUUUUUUULLLLLLLLLLLLUUUUUU',0x6129,31,18],
        ['UULLLLLLLLLLLLLLLUUUUUURRRRUUUULLLLLLLLLLLLLLLUU',0x6134,21,17],
        ['UUUUUUUU',0x6147,24,30],
        ['UUUUUUUUUUUUUUULLLLLLLLLLULULLUUUUUUUUURRRRRRRRRRRRRUUUU',0x615a,12,52]
      ]){
        walk(path);

        assert.deepEqual([map(),...position()],[address,x,y]);
        assert.deepEqual([ram[0xc2fc],ram[0xc2d9]],[0,67]);
      }
    }else enter(0xc3,6,n);
    walk('U'.repeat(37));
    assert.deepEqual([map(),...position()],[0x615a,12,16]);
    pressA();
    assert.deepEqual(battles,[0x81]);
    assert.equal(ram[0xc2fc],0x40);
    walk('UUUU');
    assert.deepEqual(position(),[12,13]);
    assert.deepEqual([ram[0xc2d9],ram[0xc2f0]],[67,0]);
    pressA();
    assert.deepEqual([ram[0xc2d9],ram[0xc2f0]],[68,1]);
  }
});
