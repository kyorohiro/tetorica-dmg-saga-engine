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
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

// Start at 00:0200 so LD SP,d16 discards the host's synthetic return address.
// After travel, release Start for one field loop and reopen the same item.
test('SM83 Start → 道具 → 転送・取消と転送先での再操作でSPと残数を確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=1000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));

  const skip=new Set([0x550,0xca,0x10,0x18,0xa4,0x1ad,0x1f23,0x2f7f,0x1a97,0x3e5b,
    0x2ece,0x1f55,0x20c8,0x3e4c,0x21ea,0x1ec2,0x29e2,0x68f,0x728,0x731,0x754,
    0xe06,0x1045,0x1570,0x191b,0x2d00]);
  const menuSkip=new Set([0x5e77,0x5eb1,0x5f2b]);
  const watch=new Set([0x1a43,0x3039,0x31e1,0x5000,0x5471,0x547f,0x5482,0x5bc6,
    0x5caa,0x5566,0x5ce1,0x5ce2,0x20,0x18a3,0x31f2,0x1a60]);

  for(const item of [0x77,0xf3]) for(const cancel of [false,true]){
    const ram=new Uint8Array(65536);
    const word=a=>ram[a]+256*ram[a+1];
    const count=rom[0x33e80+item];
    const keys=[1,1,1,1,...(cancel?[2,2,2,2]:[...Array(13).fill(0x10),1])];
    const trace=[],saved=[];
    let loop=0;
    const end=new Error('field resumed');
    const call=createCpu(a=>{
      if(a>=0xe000 && a<0xfe00) a-=0x2000;
      const bank=ram[0x2100];
      if(a===0x4003 && bank===14) return 0xc9;
      if(a===0x500f && bank===1){
        // Simulate a loaded save and take the carry branch to 00:1903.
        ram[0xc2a0]=0xe4;
        ram.set([0xf9,0x5f,25,20],0xc2a5);
        ram[0xc207]=100;
        ram.set([item,count],0xc20f);
        ram[0xc302]=0xd0;
        ram[0xff44]=0x90;
        return 0x37;
      }
      if(a===0x5010 && bank===1) return 0xc9;
      if(a>=0x4000 && a<0x8000){
        if(bank!==1) return rom[(bank-1)*0x4000+a];
        if(menuSkip.has(a)) return 0xc9;
      }
      if(watch.has(a) && call.save().pc===a){
        const {sp}=call.save();
        trace.push([a,sp]);
        if(a===0x1a43){
          loop++;
          ram[0xff89]=loop===3?0:8;
          if(loop===4) keys.push(1,1,1,1,2,2,2,2);
        }
        if(a===0x5482){
          assert.equal(word(0xc7d7),sp);
          assert.deepEqual([word(sp),ram[sp+2],word(sp+3),word(sp+5),word(sp+7)],
            [0x04ea,7,0x18a3,0x31f2,0x1a60]);
        }
        if(a===0x5bc6) assert.deepEqual([word(sp),ram[0xcff0]],[0x5566,item]);
        if(a===0x5caa) assert.equal(ram[0xff8c],cancel||loop===4?255:13);
        if(a===0x5ce2) assert.equal(sp,word(0xc7d7));
        if(loop>1 || a===0x1a60){
          assert.equal(ram[0xc210],cancel?count:count-1);
          assert.equal(word(0xc2a5),cancel?0x5ff9:0x5f24);
          if(!cancel) assert.deepEqual([ram[0xc42c]+5,ram[0xc42d]+4],[30,14]);
        }
        if(a===0x1a60){
          assert.equal(keys.length,0);
          assert.equal(ram[0x2100],7);
          assert.equal(ram[0xff8a],loop===2||loop===3?0:8);
          if(cancel || loop===4) throw end;
        }
      }
      if(skip.has(a)) return 0xc9;
      if(a===0x1a7) return 0x3e;
      if(a===0x1a8){assert.ok(keys.length);return keys.shift();}
      if(a===0x1a9) return 0xc9;
      return a<0x8000?rom[a]:ram[a];
    },(a,v)=>{
      if(a>=0xe000 && a<0xfe00) a-=0x2000;
      assert.ok(a===0 || a===0x2100 || a>=0x8000,a.toString(16));
      if(a===0xc7d7 || a===0xc7d8) saved.push([a,v]);
      ram[a]=v;
    },bootSP,0,0);
    assert.throws(()=>call(0x200),error=>error===end);
    const menuTrace=back=>[
      [0x1a43,bootSP],[0x3039,0xcefe],[0x31e1,0xcefe],[0x5000,0xcef7],
      [0x5471,0xcef7],[0x547f,0xcef7],[0x5482,0xcef7],[0x5bc6,0xcef5],[0x5caa,0xcef5],
      ...(back?[[0x5566,0xcef7]]:[[0x5ce1,0xcef5],[0x5ce2,0xcef7],[0x20,0xcef7]]),
      [0x18a3,0xcefc],[0x31f2,0xcefe],[0x1a60,bootSP]
    ];
    const saveSP=[[0xc7d7,0xf7],[0xc7d8,0xce]];
    const noMenu=[[0x1a43,bootSP],[0x3039,0xcefe],[0x1a60,bootSP]];
    assert.deepEqual(trace,cancel?menuTrace(true):[...menuTrace(false),...noMenu,...noMenu,...menuTrace(true)]);
    assert.deepEqual(saved,[[0xc7d7,0],[0xc7d8,0],...saveSP,...(cancel?[]:saveSP)]);
  }
});
