import {collect25,to501B} from './route_prior25.mjs';
import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {inventory as mapInventory,evaluate,flagCount,baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('05:4Bから7個を集めて05:B0で帰還し、25個で05:C2を経て501Bまで歩く',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x2d00,0x1570]);
  const battles=[];
  let terrain,fieldKeys;
  const stateWrites=[],branches=[];
  const call=createCpu(a=>{
    if(a===0xc2f6 && events.at(-1)===0x43 && ram[0xffa2]===8 && ram[0xffa3]===0x54)
      branches.push(ram[a]&15);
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
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xc2f6 && ((ram[a]^v)&15))stateWrites.push([events.at(-1),ram[0x2100],
      ram[0xffa2]+256*ram[0xffa3],call.save().pc,ram[a]&15,v&15]);
    ram[a]=v;
  },bootSP,0,0);
  const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),
    ...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<160 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  let talked=false;
  function at(m,x,y){
    assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255],[m,x,y]);
    if(m===0x4a0a && y===13){
      const saved=ram.slice(),cpuState=call.save(),e=events.length;
      assert.equal(ram[0xc2f6]&15,15);
      assert.deepEqual([ram[0xc600]&63,ram[0xc602]&63,ram[0xc609],ram[0xc60a]],[18,12,0x33,1]);
      walk('A');
      assert.deepEqual(events.slice(e),[0x133]);
      assert.equal(ram[0xc2f6]&15,15);
      talked=true;
      events.length=e;
      ram.set(saved);
      call.restore(cpuState);
    }
  }
  ram[0xff44]=0x90;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2fd]=0xff;
  ram.fill(255,0xc2b9,0xc2d9);
  const env={ram,call,walk,at,inventory,events,transfers,battles};
  collect25(env,true);
  assert.ok(talked);
  assert.deepEqual(stateWrites,[[0x25,0x0b,0x4a12,0x65e,0,15]]);
  assert.deepEqual(branches,[15,15,15]);
  to501B(env);
  assert.equal(ram[0xc2d9],25);
});

test('状態01の16値で配置表と00:25の更新、00:43の分岐を照合',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  const maps=mapInventory(rom.subarray(0x1c000,0x20000)).filter(m=>m.rows.some(r=>r.condition.id===1));
  assert.equal(maps.length,11);
  assert.equal(maps.flatMap(m=>m.rows).filter(r=>r.condition.id===1).length,50);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a],
    (a,v)=>{ram[a]=v;},bootSP,0,0);
  function command(pc,op){
    ram[0x2100]=ram[0xff88]=11;
    assert.equal(rom[0x28000+pc],op);
    ram.set([(pc+1)&255,(pc+1)>>8],0xffa2);
    call(rom.readUInt16LE(0x13d7+2*op));
    return ram[0xffa2]+256*ram[0xffa3];
  }
  for(let n=0;n<16;n++){
    const values=new Uint8Array(32);
    values[1]=n;
    for(const map of maps){
      ram.fill(0);
      ram.set([0xcb,0,0xc9],0xc0e9);
      ram[0xc2f6]=n;
      ram[0x2100]=ram[0xff88]=7;
      const state=call.save(),pc=map.rows[0].pc;
      state.registers.set([0xc6,0,pc>>8,pc&255],2);
      call.restore(state);
      call(0x339a);
      const slots=[];
      for(let p=0xc600;p<0xc700;p+=16)
        if(!(ram[p]&128))slots.push([ram[p]&63,ram[p+2]&63,ram[p+9],ram[p+10]]);
      const expected=evaluate(map.rows,values,new Uint8Array(flagCount)).filter(r=>r.slot);
      assert.deepEqual(slots,expected.map(r=>[r.x,r.y,r.event,r.type]));
      if(map.address===0x4a0a && n===15)assert.deepEqual(slots,[[18,12,0x33,1]]);
    }
    ram[0xc2f6]=0x80|n;
    assert.equal(command(0x5405,0x15),n===11?0x5408:0x540c);
    assert.equal(command(0x4a0f,0x14),0x4a12);
    assert.equal(ram[0xc2f6],0x8f);
  }
});
