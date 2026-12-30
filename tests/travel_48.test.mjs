import {route08} from './route_08.mjs';
import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {route48} from './route_48.mjs';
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

test('SM83 で秘宝42個から48個の取得順を確認する',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], changes=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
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
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    if(a===0xc2fa) changes.push(v>>4);
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  for(const checkLocks of [true,false]){
    ram.fill(0);ram[0xff44]=0x90;ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=changes.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0x93;
    ram[0xc2d9]=42;
    ram.fill(255,0xc2b9,0xc2d9);

    route48({ram,call,checkLocks});
    assert.deepEqual(events,[0x2a,0x1b0,0xa3,0x1b6,...(checkLocks?[0x2e]:[]),0x2e,0x2e,0xa5]);
    assert.deepEqual(battles,[8]);
    assert.deepEqual(changes,[1,2]);
    if(!checkLocks){
      route08({ram,call,after48:true});
      assert.deepEqual(changes,[1,2,3,4,5,6,7,8,9,10]);
      assert.deepEqual(battles,[8,3]);
      assert.equal(ram[0xc2d9],59);
    }
  }
});
