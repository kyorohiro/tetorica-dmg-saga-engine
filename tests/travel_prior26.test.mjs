import {route} from './route_prior26.mjs';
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

test('00:27から05:9Eまで歩き、00:52の往復と50FEの通行条件を比較する',local,async()=>{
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
  const call=createCpu(a=>{
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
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
  function at(m,x,y){
    assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255],[m,x,y]);
  }
  const initial=call.save();
  for(const mode of ['noTalk','straight','detour']){
    call.restore(initial);
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    const counts=[3,3,3,3,3,3,3,3,0,0,0,0,0,1];
    const check=()=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    const gate=()=>[ram[0xc304],ram[0xc305],ram[0xc31a]];
    ram.set(inventory(counts),0xc2d9);
    ram[0xc0a9]=38;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([0x7c,5],0xc442);
    call(0x391d);
    at(0x4fdf,46,24);
    walk(route.town);
    at(0x501b,10,26);
    walk(route.face);
    at(0x501b,10,5);
    check();
    assert.equal(ram[0xc2f8],0);
    if(mode!=='noTalk'){
      walk(route.talk);
      counts[3]++;
      assert.deepEqual(events,[0x27]);
      assert.equal(ram[0xc2f8],0x10);
      check();
    }
    if(mode==='noTalk'){
      const r=ram.slice(),c=call.save(),length=transfers.length;
      for(let state=0;state<16;state++)for(const n of [3,4]){
        ram.set(r);call.restore(c);events.length=0;transfers.length=length;
        ram[0xc2f8]=state<<4;
        counts[3]=n;ram.set(inventory(counts),0xc2d9);
        walk(route.leave+route.north+route.cross);
        at(0x4fdf,37,state===0?37:39);
        assert.deepEqual(events,state===0?[]:[0x52]);
        check();
      }
      ram.set(r);call.restore(c);events.length=0;transfers.length=length;
      counts[3]=3;
    }
    walk(route.leave);
    at(0x4fdf,26,25);
    assert.deepEqual(transfers,[0x57c,0x585,0x6ff]);
    walk(route.north);
    at(0x4fdf,37,37);
    if(mode==='noTalk'){
      walk('DD');
      at(0x4fdf,37,37);
      assert.deepEqual(events,[]);
      assert.equal(ram[0xc2f8],0);
      check();
      continue;
    }
    walk(route.cross);
    at(0x4fdf,37,39);
    assert.deepEqual(events,[0x27,0x52]);
    assert.deepEqual(gate(),[2,0x20,13]);
    walk(route.cave);
    at(0x50df,27,6);
    walk(route.second);
    at(0x50ea,13,18);
    walk(route.third);
    at(0x50fe,20,13);
    walk(route.junction);
    at(0x50fe,15,12);
    if(mode==='straight'){
      const start=ram.slice(),cpuStart=call.save(),n=transfers.length;
      assert.equal(start[0xc305]&15,0);
      assert.deepEqual([0xc534,0xc535,0xc53e,0xc53f].map(a=>start[a]),[1,0x52,4,0x52]);
      const exits={U:[0,-1],D:[0,1],L:[-1,0],R:[1,0]};
      for(const [path,mask] of [['LLL',1],['LLLLR',1],[route.detour,2],[route.detour+'DU',2]]){
        ram.set(start);call.restore(cpuStart);
        walk(path.slice(0,-1));
        assert.equal(ram[0xc434],mask);
        walk(path.at(-1));
        at(0x50fe,12,12);
        assert.equal(ram[0xc434],mask);
        const center=ram.slice(),cpuCenter=call.save();
        for(const [d,[dx,dy]] of Object.entries(exits)){
          ram.set(center);call.restore(cpuCenter);
          walk(d);
          at(0x50fe,12+(mask===1?dx:0),12+(mask===2?dy:0));
          assert.equal(ram[0xc434],mask);
        }
        // 到着状態のまま仮の相手を置く。会話要求を読むだけでイベントは起動しない。
        for(const [face,d] of [...'DULR'].entries())for(let npc=0;npc<4;npc++){
          ram.set(center);call.restore(cpuCenter);
          const [dx,dy]=exits[d],x=12+dx,y=12+dy;
          ram[0xc436]=face;ram[0xff89]=1;
          ram[0xd000+y*64+x]|=128;
          ram.set([x,0,y,0,0,0,0,0,0,0x27,0,npc],0xc600);
          ram[0xc442]=ram[0xc443]=255;
          call(0x3039);
          const match=npc===0 || (npc&mask)!==0;
          assert.deepEqual([ram[0xc442],ram[0xc443]],match?[0x27,0]:[255,255]);
        }
        if(path!=='LLL')continue;
        // 北隣の地形属性と現在マスクだけを変え、通行と到着後の更新を分離。
        const passed=[0,0];
        for(let low=0;low<16;low++)for(let attr=0;attr<16;attr++)for(let m=0;m<4;m++){
          ram.set(center);call.restore(cpuCenter);
          ram[0xc305]=(center[0xc305]&0xf0)|low;
          ram[0xc534]=attr;ram[0xc434]=m;
          walk('U');
          const bits=attr&3;
          const blocked=low!==0 ? !!(attr&8) : bits===3 || (bits&m)!==0;
          if(ram[0xc42d]+4===11)passed[low===0?0:1]++;
          at(0x50fe,12,blocked?12:11);
          assert.equal(ram[0xc434],blocked || (attr&4)?m:[0,2,1,0][bits]);
        }
        assert.deepEqual(passed,[32,480]);
      }
      assert.equal(transfers.length,n);
      ram.set(start);call.restore(cpuStart);
    }
    // 同じ地点でも進入経路で C434 が異なる。
    walk(mode==='straight'?'LLL':route.detour);
    at(0x50fe,12,12);
    assert.equal(ram[0xc434],mode==='straight'?1:2);
    const r=ram.slice(),c=call.save();
    for(let mask=0;mask<4;mask++){
      ram.set(r);call.restore(c);ram[0xc434]=mask;
      walk(route.south);
      at(0x50fe,12,mask&1?12:13);
      assert.equal(ram[0xc434],mask&1?mask:2);
    }
    ram.set(r);call.restore(c);
    walk(route.south);
    if(mode==='straight'){
      at(0x50fe,12,12);
      continue;
    }
    at(0x50fe,12,13);
    walk(route.fourth);
    at(0x5117,36,27);
    walk(route.exit);
    at(0x5131,32,42);
    assert.deepEqual(transfers,[0x57c,0x585,0x6ff,0x596,0x598,0x59a,0x59c,0x59e]);
    assert.equal(ram[0xc2f8],0x10);
    check();
    for(const [id,path] of [[4,'LLUUUUUURRUUUUUURUUULLUA'],[7,'RRUA'],[10,'LUUA']]){
      walk(path);
      counts[id]++;
      check();
    }
    assert.equal(ram[0xc2f8],0x11);
    walk('UUUUU');
    at(0x4fdf,24,48);
    assert.equal(transfers.at(-1),0x5a0);
    walk('UUUUUUUUURRRRRRRRRRRRR');
    at(0x4fdf,37,39);
    assert.deepEqual(gate(),[2,0x20,13]);
    walk('U');
    at(0x4fdf,37,37);
    assert.deepEqual(gate(),[0,0,12]);
    assert.deepEqual(events,[0x27,0x52,0x56,0x52]);
    check();
  }
});
