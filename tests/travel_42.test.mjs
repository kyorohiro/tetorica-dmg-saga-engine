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

test('SM83 で戦闘88前後の秘宝取得と42個の門から06:19への南下を確認',local,async()=>{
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
    if(a===0xc2f9) changes.push(v&15);
    if(a===0xc2e4 || a===0xc2e8) gains.push([(a-0xc2da)/2,v,battles.length]);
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
  function south(id){
    at(id,32,2);
    for(let frame=0;frame<1200 && map()===id;frame++){
      ram[0xff89]=(y()>=7 && y()<=58)||y()===63?0:128;
      call(0x1a43);
    }
  }
  function gate(id){
    at(id,32,2);
    walk('D2R6U1R1U1R1');
    at(id,40,2);
    walk('U1');
  }
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  const initial=call.save();
  for(const start of [39,40]){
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
    // 集計順の最後の01:94で得る番号00を、比較試行では1個減らす。
    const counts=[start===40?5:4,5,5,5,5,4,5,4,0,0,1,0,0,1];
    ram.set(inventory(counts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0xe8,5],0xc442);
    call(0x391d);
    gate(0x5321);
    at(0x61fe,32,20);
    walk('L4');
    south(0x5533);
    at(0x54fe,27,14);
    assert.equal(ram[0xc2fd],0x73);
    walk('L10U4');
    at(0x54fe,17,10);
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    walk('U1');
    at(0x51de,17,16);
    assert.equal(ram[0xc2fd],0x83);
    assert.deepEqual(changes,[1,2,3,4,5,6]);
    assert.deepEqual(battles,[0x88]);
    assert.deepEqual(gains,[[5,5,0],[7,5,1]]);
    counts[5]++;
    counts[7]++;
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));

    walk('D2');
    at(0x5150,15,10);
    walk('D1L5D4R5D7L1D13');
    at(0x4fdf,36,19);
    walk('D1L3U1L2U1L1U1L1U1L2U2L1U2L1U1L1U1L4');
    at(0x5000,32,61);
    walk('U57');
    gate(0x5000);
    at(0x61fe,48,30);
    walk('L1U6L1U2L10D1L5');
    gate(0x5321);
    at(0x61fe,32,20);
    walk('L4');
    gate(0x5533);
    assert.deepEqual(events,[0x48,4,4,0x32,0x97,9,0x32,4,4,0x47,0x48,0x49]);
    const route=[0x5e9,0x5ef,0x5ed,0x6d2,0x5a2,0x5c1,0x5c5,0x5e8,0x5e9,0x5ef];
    if(start===39){
      at(0x5533,40,2);
    }else{
      at(0x61fe,26,22);
      walk('D4L1');
      south(0x559f);
      at(0x64fb,58,30);
      route.push(0x5f0,0x61b,0x619);
      assert.deepEqual(events.slice(-4),[4,4,0x32,0x98]);
      assert.deepEqual([ram[0xc2fd],ram[0xc2fa]>>4],[0x93,0]);
      assert.ok(ram.slice(0xc2b9,0xc2d9).every(v=>v===255));
    }
    assert.deepEqual(transfers,route);
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
  }
});
