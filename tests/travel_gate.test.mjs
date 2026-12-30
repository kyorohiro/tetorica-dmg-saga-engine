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

test('Local SM83: 07:6010 approach to 06:AA via south, west and north entrances',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  // Same frame boundary, random movement and video stubs as item_runtime's returnMap.
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,
    0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const up=64,right=16;
  function route(from,state0c,state10,state12=0){
    const r=new Uint8Array(65536);
    const scripts=[], exits=[], steps=[];
    const scene=new Error('stop at dialogue boundary');
    const word=a=>r[a]+256*r[a+1];
    const call=createCpu(pc=>{
      if(skip.has(pc)) return 0xc9;
      const bank=r[0x2100];
      if(pc===0x391d && !r[0xc443]) scripts.push(r[0xc442]);
      if(pc===0x1ad9) exits.push(word(0xc442));
      if(pc===0x710 && bank===11){
        steps.push(word(0xffa2));
        if([0x602c,0x546c].includes(word(0xffa2))) throw scene;
      }
      if(pc>=0x8000) return r[pc];
      return rom[pc<0x4000?pc:(bank-1)*0x4000+pc];
    },(a,v)=>{
      assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
      r[a]=v;
    },0xfffe,0,0);
    r[0xff88]=r[0x2100]=7;
    r.set([0,0xc8],0xc779);
    r.set([0xcb,0,0xc9],0xc0e9);
    r[0xc2a0]=0xe4;
    r[0xc2f6]=0xb0;
    r[0xc2fc]=state0c*16+4;
    r[0xc2fd]=0xe3;
    r[0xc2fe]=state10<<4;
    r[0xc2ff]=state12<<4;
    r[0xc302]=0xd0;
    r[0xc0a9]=38;
    r.set([0xf9,0x5f],0xc2a5);
    r.set([from,6],0xc442);
    call(0x391d);
    assert.equal(word(0xc2a5),0x6010);
    function walk(key,n){
      for(let i=0;i<n;i++){
        r[0xff89]=key;
        call(0x1a43);
        r[0xff89]=0;
        for(let j=0;j<16 && r[0xc43d];j++) call(0x1a43);
        assert.equal(r[0xc43d],0);
        call(0x1a43);
      }
    }
    try{
      if(from===0xba) walk(right,9);
      walk(up,from===0xa8?13:from===0xba?3:1);
    }catch(e){if(e!==scene) throw e;}
    assert.equal(r[0xc2fc],state0c*16+4);
    assert.equal(r[0xc2fe],state10<<4);
    assert.equal(r[0xc302],0xd0);
    return {location:[word(0xc2a5),r[0xc42c]+5,r[0xc42d]+4],scripts,exits,steps,progress:r[0xc2fd]};
  }
  for(const from of [0xba,0xa8,0xab]) for(let n=0;n<16;n++) for(let gate=0;gate<16;gate++){
    const {location,scripts,exits,steps,progress}=route(from,n,gate);
    const south=from===0xa8;
    const early=south && n<3;
    const pass=!early && n>=2 && gate>0;
    const label=JSON.stringify({from,n,gate});
    assert.deepEqual(exits,pass?[0x6aa]:[],label);
    assert.deepEqual(location,pass?[0x6097,32,61]:[0x6010,32,early?36:from===0xba && n<2?31:29],label);
    assert.deepEqual(scripts,[...(south?[0x85]:[]),...(early||n<2?[]:[pass?0x32:0x4d])],label);
    if(south) assert.deepEqual(steps.slice(0,early?2:4),early?[0x6025,0x602c]:[0x6025,0x6028,0x415c,0x602b],label);
    assert.equal(progress,pass?0xf3:0xe3,label);
  }
  assert.deepEqual(route(0xba,3,1,1).location,[0x6010,25,31]);
});
