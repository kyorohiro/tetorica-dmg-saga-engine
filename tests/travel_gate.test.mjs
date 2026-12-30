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
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

test('Local SM83: 07:6010 approach to 06:AA via south, west and north entrances',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const {createCpu}=await import(cpu);
  // This one call includes the entire scripted battle scene and several NPC walks.
  const extended=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=3000000;');
  const sceneCpu=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  // Same frame boundary, random movement and video stubs as item_runtime's returnMap.
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,
    0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const up=64,right=16;
  function route(from,state0c,state10,state12=0,{victory=false,southExit=false,state1b=0}={}){
    const r=new Uint8Array(65536);
    const scripts=[], exits=[], steps=[];
    const scene=new Error('stop at dialogue boundary');
    const word=a=>r[a]+256*r[a+1];
    let talking=false, terrain;
    const battles=[], snapshots=[];
    const changes=[], transfers=[];
    const call=(victory?sceneCpu.createCpu:createCpu)(pc=>{
      if(talking && dialogue.has(pc)) return 0xc9;
      // The 00:84 victory fixture in item_runtime, preserving the result check.
      if(victory && pc===0x190f){
        battles.push(r[0xc7f3]);
        return 0xc9;
      }
      if(victory && r[0x2100]===13){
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
      if(victory && pc===0xf10){
        assert.equal(r[0xc763],0);
        r.set(terrain,0xd000);
        terrain=null;
      }
      if(victory && pc===0x3fcd) snapshots.push([pc,r[0xc2d9],r[0xc2fc]>>4]);
      if(skip.has(pc)) return 0xc9;
      const bank=r[0x2100];
      if(pc===0x391d && !r[0xc443]) scripts.push(r[0xc442]);
      if(southExit && pc===0x391d && word(0xc442)===0x8c)
        assert.deepEqual([word(0xc2a5),r[0xc42c]+5,r[0xc42d]+4],[0x5ff9,32,28]);
      if(southExit && pc===0x3934 && r[0xc443]===6) transfers.push(r[0xc442]);
      if(pc===0x1ad9) exits.push(word(0xc442));
      if(pc===0x710 && bank===11){
        steps.push(word(0xffa2));
        const at=word(0xffa2);
        if(victory && at===0x602c) talking=true;
        if(victory && [0x612d,0x6153,0x61c3,0x6291,0x63db,0x63dd].includes(at))
          snapshots.push([at,r[0xc2d9],r[0xc2fc]>>4]);
        if((at===0x602c && !victory) || at===0x546c) throw scene;
      }
      if(pc>=0x8000) return r[pc];
      return rom[pc<0x4000?pc:(bank-1)*0x4000+pc];
    },(a,v)=>{
      assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000));
      if(southExit && a===0xc303) changes.push([steps.at(-1),r[a],v]);
      r[a]=v;
    },bootSP,0,0);
    r[0xff88]=r[0x2100]=7;
    seedDialogueStack(r);
    r.set([0xcb,0,0xc9],0xc0e9);
    r[0xc2a0]=0xe4;
    r[0xc2f6]=0xb0;
    r[0xc2fc]=state0c*16+4;
    r[0xc2fd]=0xe3;
    r[0xc2fe]=state10<<4;
    r[0xc2ff]=state12<<4;
    r[0xc302]=0xd0;
    if(southExit) r[0xc303]=0xa0|state1b;
    r[0xc0a9]=38;
    if(victory){
      r.set(rom.subarray(0xe6,0xef),0xc0e0);
      r[0xc2d9]=67;
      call(0xf48);
      assert.equal(r[0xc284],0xeb);
    }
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
      if(victory){
        walk(up,5);
        assert.deepEqual([word(0xc2a5),r[0xc42c]+5,r[0xc42d]+4],[0x5ff9,30,12]);
        assert.deepEqual(battles,[1]);
        assert.deepEqual(snapshots,[
          [0x612d,67,state0c],[0x6153,67,state0c],[0x61c3,67,state0c+1],
          [0x3fcd,0,state0c+1],[0x6291,0,state0c+1],[0x63db,0,state0c+2],[0x63dd,0,state0c+3]
        ]);
        assert.deepEqual([r[0xc2f6]>>4,r[0xc284],r[0xc2fd]],[10,0xea,0xf3]);
        call(0x1a43);
        talking=false;
        if(southExit){
          assert.equal(r[0xc303],0xa0);
          walk(128,16);
          walk(right,2);
          assert.deepEqual([word(0xc2a5),r[0xc42c]+5,r[0xc42d]+4],[0x5ff9,32,27]);
          walk(128,1);
          assert.deepEqual(transfers,[0xa8,0xb7,0xb0]);
          assert.deepEqual(changes,state0c===0?[[0x47cb,0xa0|state1b,0xa0],[0x6436,0xa0,0xa1]]:
            [[0x47cb,0xa0|state1b,0xa0]]);
          assert.equal(r[0xc303],state0c===0?0xa1:0xa0);
        }else{
          walk(right,11);
          walk(up,3);
        }
      }else{
        if(from===0xba) walk(right,9);
        walk(up,from===0xa8?13:from===0xba?3:1);
      }
    }catch(e){if(e!==scene) throw e;}
    assert.equal(r[0xc2fc],(state0c+(victory?3:0))*16+4);
    if(victory) assert.equal(r[0xc2d9],0);
    assert.equal(r[0xc2fe],state10<<4);
    assert.equal(r[0xc302],0xd0);
    return {location:[word(0xc2a5),r[0xc42c]+5,(r[0xc42d]+4)&255],scripts,exits,steps,progress:r[0xc2fd]};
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
  for(const n of [0,1,2]) for(const gate of [0,1,15]){
    const {location,scripts,exits,steps}=route(0xa8,n,gate,0,{victory:true});
    assert.deepEqual(exits,gate?[0x6b7,0x6ba,0x6aa]:[0x6b7,0x6ba]);
    assert.deepEqual(location,gate?[0x6097,32,61]:[0x6010,32,29]);
    assert.equal(scripts.at(-1),gate?0x32:0x4d);
    if(!gate) assert.deepEqual(steps.slice(-2),[0x546a,0x546c]);
  }
  for(const n of [0,1,2]) for(const state1b of [0,1,15]){
    const {location,scripts,steps}=route(0xa8,n,0,0,{victory:true,southExit:true,state1b});
    assert.deepEqual(scripts.slice(-3),[0x31,0x31,0x8c]);
    assert.deepEqual(location,[0x60a8,11,2]);
    assert.deepEqual(steps.slice(steps.indexOf(0x642d)),n===0?
      [0x642d,0x6430,0x6433,0x6436,0x6439]:[0x642d,0x6430,0x6433,0x643a]);
  }
  assert.deepEqual(route(0xba,3,1,1).location,[0x6010,25,31]);
});
