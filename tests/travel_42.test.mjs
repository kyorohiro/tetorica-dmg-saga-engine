import {route42} from './route_42.mjs';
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
  const battles=[], party=[];
  const position=()=>[ram[0xc42c]+5,ram[0xc42d]+4];
  let terrain,fieldKeys;
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0xf48 || a===0x190f || (a===0x391d && ram[0xc443]===0 && ram[0xc442]===9))
      party.push([a,...position(),ram[0xc2f6]>>4,ram[0xc284]]);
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
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  const initial=call.save();
  function prepare(start){
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    party.length=battles.length=events.length=changes.length=gains.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    // 集計順の最後の01:94で得る番号00を、比較試行では1個減らす。
    const counts=[start===40?5:4,5,5,5,5,4,5,4,0,0,1,0,0,1];
    ram.set(inventory(counts),0xc2d9);
    ram[0xc0a9]=38;
  }
  for(const start of [39,40]){
    prepare(start);
    route42({ram,call,events,battles,transfers,inventory});
    assert.deepEqual(changes,[1,2,3,4,5,6]);
    assert.deepEqual(gains,[[5,5,0],[7,5,1]]);
  }

  // Isolate the approach from 05:ED. Only state 07 varies across trials.
  function step(key,n=1){
    for(let i=0;i<n;i++){
      ram[0xff89]=key;
      call(0x1a43);
      ram[0xff89]=0;
      for(let j=0;j<16 && ram[0xc43d];j++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
  }
  function enter(s){
    prepare(40);
    ram[0xc2f6]=0x60;
    ram[0xc2f8]=0x50;
    ram[0xc2f9]=0x50+s;
    ram[0xc2fd]=0x73;
    call(0xf48);
    party.length=0;
    ram.set([0x33,0x55],0xc2a5);
    ram.set([0xed,5],0xc442);
    call(0x391d);
    assert.deepEqual(position(),[27,14]);
  }
  for(let s=0;s<16;s++){
    enter(s);
    step(32,10);
    step(64,4);
    for(const key of [1,32,16]){
      step(key);
      assert.deepEqual(position(),[17,10]);
      assert.deepEqual(events,[]);
    }
    step(64);
    const entry=[0x391d,17,9,6,0xe6];
    assert.deepEqual(events,[9]);
    if(s<=2){
      assert.deepEqual(party,[entry,[0xf48,17,8,7,0xe6],[0x190f,17,8,7,0xe7]]);
      assert.deepEqual(battles,[0x88]);
      assert.deepEqual(changes,[1,2,3,4,5,6].map(n=>s+n));
      assert.deepEqual([ram[0xc2a5],ram[0xc2a6],...position(),ram[0xc2f6]>>4],[0xde,0x51,17,16,0]);
    }else{
      assert.deepEqual(position(),[17,9]);
      step(64,3);
      step(1);
      assert.deepEqual(position(),[17,s===5?7:6]);
      assert.deepEqual(events,s===5?[9,0]:[9]);
      assert.deepEqual(party,[entry]);
      assert.deepEqual(battles,[]);
      assert.deepEqual(changes,[]);
      assert.equal(ram[0xc2f6]>>4,6);
    }
  }

  // Search the unmodified map first. Stop a branch at its first script or exit.
  for(const s of [0,1,2]){
    enter(s);
    const queue=[],seen=new Set(),cells=new Set(),ends=new Set();
    function enqueue(){
      const cell=position().join(',');
      const key=cell+','+ram[0xc436];
      if(seen.has(key)) return;
      seen.add(key);
      cells.add(cell);
      queue.push([ram.slice(),call.save()]);
    }
    enqueue();
    for(const [memory,cpuState] of queue){
      for(const key of [16,32,64,128,1]){
        ram.set(memory);
        call.restore(cpuState);
        events.length=transfers.length=0;
        const from=position().join(',');
        step(key);
        if(events.length || transfers.length){
          ends.add([from,key,events.join('/'),transfers.join('/')].join(':'));
        }else{
          enqueue();
        }
      }
      assert.ok(seen.size<=143);
    }
    assert.equal(seen.size,143);
    assert.equal(cells.size,44);
    for(const cell of ['17,5','16,6','18,6','17,7']) assert.ok(!cells.has(cell));
    // 00:32 and 05:EB on the way out, or the 00:09 floor trigger.
    assert.deepEqual(ends,new Set(['27,14:64:50:1515','28,13:32:50:1515',
      '26,13:16:50:1515','17,10:64:9:']));

    // Positive control only: replace one decoded tile in RAM, never the ROM.
    enter(s);
    const floor=0xd000+9*64+17;
    assert.equal(ram[floor],0x40); // numbered event 0 after 00:2647
    assert.equal(ram[floor-64],s===1?0x94:0x14);
    ram[floor]=ram[floor-64]&31; // omit NPC occupancy on the source tile
    step(32,10);
    step(64,5);
    if(s===1){
      step(32); // go around NPC 1 at (17,8)
      step(64,2);
      step(16);
    }else step(64,2);
    step(64);
    assert.deepEqual(position(),[17,7]);
    assert.deepEqual(events,[]);
    step(1);
    assert.deepEqual(events,s===2?[0]:[0x198]);
    assert.deepEqual(battles,s===2?[]:[0x88]);
    assert.deepEqual(party,s===2?[]:[[0xf48,17,6,7,0xe6],[0x190f,17,6,7,0xe7]]);
  }
});
