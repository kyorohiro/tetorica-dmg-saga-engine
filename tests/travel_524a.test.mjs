import {raceControl,raceTo67} from './route_race67.mjs';
import {route08} from './route_08.mjs';
import {route48} from './route_48.mjs';
import {after47,songMenu} from './route_after47.mjs';
import {collect25,to501B} from './route_prior25.mjs';
import {to5131} from './route_prior26.mjs';
import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {dialogue as decodeDialogue} from '../docs/viewer/dialogue.mjs';
import {scriptEntry} from '../docs/viewer/movement.mjs';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('524Aの01:76と状態05を比較し、01:ECからレースを経て67個の門まで歩く',local,async()=>{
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
  const battles=[], moves=[];
  let terrain,fieldKeys;
  let trace;
  const menu=songMenu(ram);
  const control=raceControl(ram), calls=[];
  const call=createCpu(a=>{
    const override=menu.read(a)??control.read(a);
    if(override!==undefined)return override;
    if(trace && a===0x710){
      trace.push({bank:ram[0x2100],pc:ram[0xffa2]+256*ram[0xffa3],state:ram[0xc305]>>4,y:ram[0xc42d]+4});
    }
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
    if(a===0x1ad9 || (a===0x391d && ram[0xc443]<=1))calls.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x1ad9)moves.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || (control.skipDialogue && dialogue.has(a))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (menu.active && a>=0x9800 && a<0xa000));
    if(trace && a===0xc305)trace.writes.push([call.save().pc,v>>4]);
    if(a===0xc2f8) changes.push(v>>4);
    if([0xc2da,0xc2dc,0xc2de].includes(a)) gains.push([(a-0xc2da)/2,v,battles.length]);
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
  function compareGate(direction){
    const snapshot=ram.slice(),cpuState=call.save(),history=events.length;
    const entry=scriptEntry(rom,0,0x52);
    // Cross 1D and 1E at 0D=0, then sweep 0D on the north branch.
    const cases=[];
    for(let n=0;n<16;n++){
      for(let b=0;b<16;b++)cases.push([n,b,0]);
      if(n)cases.push([2,0,n]);
    }
    for(const [gate,adjacent,progress] of cases){
      ram.set(snapshot);
      call.restore(cpuState);
      events.length=history;
      ram[0xc304]=gate;
      ram[0xc305]=adjacent<<4;
      ram[0xc2fc]=(ram[0xc2fc]&0xf0)|progress;
      trace=[];
      trace.writes=[];
      walk(direction);
      assert.deepEqual(events.slice(history),[0x52]);
      const values=new Uint8Array(32);
      values[0x1d]=gate;
      values[0x0d]=progress;
      const decoded=decodeDialogue(rom,entry,values);
      assert.equal(decoded.end,'finished');
      assert.deepEqual(trace.map(t=>[t.bank,t.pc]),decoded.steps.map(t=>[t.bank,t.pc]));
      assert.deepEqual([trace[0].state,trace[0].y],[0,38]);
      const north=gate===2, keep=north && progress>=2 && progress<=8;
      assert.ok(trace.writes.some(([pc,v])=>pc===0x3a73 && v===0));
      assert.equal(trace.writes.some(([pc,v])=>pc===0x3a9e && v===0),north&&!keep);
      const y=north?37:39;
      at(0x4fdf,37,y);
      assert.deepEqual([trace.at(-1).state,trace.at(-1).y],[north?(keep?1:3):2,y]);
      assert.deepEqual([ram[0xc304],ram[0xc305],ram[0xc31a]],north?[0,keep?16:0,12]:[2,32,13]);
    }
    trace=undefined;
    ram.set(snapshot);
    call.restore(cpuState);
    events.length=history;
  }
  const initial=call.save();
  for(const [recruit,state05,start] of [
    [false,1,'direct'],[true,0,'direct'],[true,1,'direct'],
    [true,1,'eighteen'],[true,1,'town'],[true,1,'approach'],[true,1,'gate']
  ]){
    const fromTown=start==='town'||start==='eighteen';
    const from26=start!=='direct';
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=changes.length=gains.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);
    // 00:56までの29個。
    const counts=[3,3,3,4,4,3,3,4,0,0,1,0,0,1];
    ram[0xc0a9]=38;
    if(from26){
      const before=counts.slice();
      for(const id of [4,7,10])before[id]--;
      ram.set([0xfe,0x61],0xc2a5);
      if(fromTown){
        const prior=before.slice();
        prior[3]--;
        if(start==='eighteen'){
          const env={ram,call,walk,at,inventory,events,transfers,battles};
          collect25(env);
          to501B(env);
          assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(prior));
          // Keep the machine intact, reset only the observation logs.
          events.length=changes.length=battles.length=gains.length=0;
          transfers.splice(0,transfers.length-1);
          walk(to5131.slice(1).join(''));
        }else{
          ram.set(inventory(prior),0xc2d9);
          ram.set([0x7c,5],0xc442);
          call(0x391d);
          walk(to5131.join(''));
        }
        assert.deepEqual(events,[0x27,0x52]);
        assert.deepEqual(transfers,[...(start==='eighteen'?[]:[0x57c]),0x585,0x6ff,0x596,0x598,0x59a,0x59c,0x59e]);
        assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(before));
        events.length=0;
        transfers.splice(0,transfers.length-1);
      }else{
        ram.set(inventory(before),0xc2d9);
        ram[0xc2f8]=0x10;
        ram.set([0x9e,5],0xc442);
        call(0x391d);
      }
      at(0x5131,32,42);
      for(const [id,path] of [[4,'LLUUUUUURRUUUUUURUUULLUA'],[7,'RRUA'],[10,'LUUA']]){
        if(id===10)assert.equal(ram[0xc2f8],0x10);
        walk(path);
        before[id]++;
        assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(before));
      }
      assert.equal(ram[0xc2f8],0x11);
      walk('UUUUU');
      at(0x4fdf,24,48);
      walk('UUUUUUUUURRRRRRRRRRRRR');
      if(!fromTown)walk('U');
      at(0x4fdf,37,39);
      assert.deepEqual(events,fromTown?[0x56]:[0x56,0x52]);
      assert.deepEqual([...ram.slice(0xc304,0xc306),ram[0xc31a]],[2,0x20,13]);
      if(start==='gate'){
        compareGate('U');
        walk('U');
        at(0x4fdf,37,37);
        compareGate('D');
        // Round trip without writing any state between inputs.
        walk('D');
        at(0x4fdf,37,39);
        assert.equal(ram[0xc304],2);
        walk('U');
        at(0x4fdf,37,37);
        assert.equal(ram[0xc304],0);
        continue;
      }
      walk('U');
      at(0x4fdf,37,37);
      assert.deepEqual([...ram.slice(0xc304,0xc306),ram[0xc31a]],[0,0,12]);
      walk('UUUL'+'U'.repeat(15)+'LUUULLULUUUUUURURRRD');
      at(0x520c,32,8);
      walk('DDDDDRRRDDDRRRRRRRRRRDDDRRRRRRDDDDDDDDRRDD');
      at(0x5221,19,17);
      walk('DDDDDDDRDDRRRRRDDDDDDDDDDDDLLLLLDD');
      at(0x522c,18,41);
      walk('DRRRUUUUUUURUUUUUURRRRRRRUUUURRDDRRRDDDRRDD');
      at(0x523f,14,8);
      walk('DDDDDDRRDDDDDDDRRRRRRRRRRRRRRRDDDDDDDDDDDRRRRDDRRRRRRRRDDRDD');
      assert.deepEqual(events,fromTown?[0x56,0x52]:[0x56,0x52,0x52]);
      assert.deepEqual(transfers,[0x59e,0x5a0,0x5aa,0x5ac,0x6cc,0x6d8,0x6da]);
      assert.equal(ram[0xc2f8],0x11);
      // Only reset observations for comparison with direct entry.
      events.length=changes.length=0;
      transfers.splice(0,6);
    }else{
      ram.set(inventory(counts),0xc2d9);
      ram[0xc2f8]=0x10+state05;
      ram.set([0x3f,0x52],0xc2a5);
      ram.set([0xda,6],0xc442);
      call(0x391d);
    }
    at(0x524a,39,from26?8:7);
    walk('D'.repeat(16)+'RRRRRDDDDDDDDDRRRRR');
    at(0x524a,48,32);
    const bag=new Uint8Array(32).fill(255);
    function check(member,slot){
      assert.deepEqual([ram[0xc2f6]>>4,ram[0xc284]],[member,slot]);
      assert.deepEqual(ram.slice(0xc2b9,0xc2d9),bag);
      assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory(counts));
    }
    check(0,0);
    if(!recruit){
      walk('RRRRRRRRRRUUUUU');
      at(0x524a,48,27);
      assert.deepEqual([events,changes,battles],[[],[],[]]);
      check(0,0);
      continue;
    }
    walk('A');
    assert.deepEqual(events,[0x176]);
    check(5,0xe5);
    walk('RRRRRRRRRRUUUUU');
    at(0x524a,58,27);
    walk('UA');
    at(0x5150,15,10);
    assert.deepEqual(events,[0x176,0x1ec]);
    assert.deepEqual(changes,[2,3,4,5]);
    assert.deepEqual(gains,[[0,4,1],[1,4,1],[2,4,1]]);
    counts[0]++; counts[1]++; counts[2]++;
    bag.set([0x1e,4]);
    check(0,0xe5);
    walk('DLLLLLDDDDRRRRRDDDDDDDLDDDDDDDDDDDDD');
    at(0x4fdf,36,19);
    walk('DDDDDDDRRRRRRRRRRUUU');
    assert.deepEqual(events,[0x176,0x1ec,0x26]);
    assert.deepEqual(transfers,[0x6da,0x5a5,0x6d2,0x5a2,state05?0x5b5:0x5b4]);
    assert.deepEqual(battles,[0x0b]);
    check(0,0xe5);
    if(!state05){
      at(0x526b,19,8);
      continue;
    }
    at(0x5274,19,8);
    walk('DDDDDDDRRRRRUU');
    at(0x527f,29,4);
    walk('ULLLDLLLLLLLLLLLLDLLLLDDDDDRRDDDDRRRRRRRRRRRRRRRRRUU');
    at(0x528a,6,18);
    walk('UUULLLLUUUUUUUUUUUUUU');
    at(0x529d,3,5);
    walk('UULLDDDDDDDRRRRRRRRRRRRRRURUU');
    at(0x52b6,27,18);
    walk('UUUUUUUULLLLLLLLLLLLLLLLULLLUUUULLLLLLUU');
    at(0x52c9,2,25);
    check(0,0xe5);
    walk('UUUURRRRRRRRRUUUUUUUUUUUUUUUUUUU');
    at(0x52dc,23,20);
    assert.deepEqual(transfers.slice(5),[0x5b9,0x5bd,0x6db,0x6dd,0x6df,0x5c0]);
    for(const [id,path] of [[2,'UUUULLUUUUUUUULUUU'],[5,'DDRDDDDDDDDRRRRRRRUURUUUUU'],[6,'DDDDDDLLLLLLLLLLLUUUU']]){
      walk(path+'A');
      counts[id]++;
      check(0,0xe5);
    }
    assert.equal(ram[0xc2d9],35);
    assert.equal(ram[0xc2f8],0x51);
    if(start==='eighteen'){
      const e=events.length,t=transfers.length;
      walk('DDDRRRRRRRRRRRUUUUUUDDDDLDDLLLLLLLUUUUUUUULUUDDRDDDDDDDDRRDDDD');
      at(0x52dc,23,20);
      walk('UUUURUUUUUUUUUUURRRRRUUUU');
      at(0x4fdf,46,24);
      walk('DDLLULUUUUULLLLLLLLLLULLULULULLUULUULULULLLL');
      at(0x5000,32,61);
      assert.equal(ram[0xc2fd],0xf3);
      const base=ram.slice(),cpuBase=call.save(),n=events.length;
      function climb(inputs,calls){
        const turns=new Map([[54,[7,0xf5]],[105,[59,0xf3]],[106,[57,0xf4]],[157,[5,0xff]]]);
        for(let i=0;i<inputs;i++){
          assert.notEqual((ram[0xc42d]+4)&255,2);
          walk('U');
          if(inputs===160 && turns.has(i+1)){
            assert.deepEqual([(ram[0xc42d]+4)&255,ram[0xc2fd]],turns.get(i+1));
          }
        }
        at(0x5000,32,2);
        assert.equal(ram[0xc2fd],0xff);
        assert.deepEqual(events.slice(n),Array(calls).fill(4));
        assert.equal(transfers.length,t+2);
      }
      for(let mask=0;mask<16;mask++){
        ram[0xc2fd]=0xf0|mask;
        climb(...({4:[160,5],5:[58,3],15:[59,4]}[mask]??[57,2]));
        ram.set(base);call.restore(cpuBase);events.length=n;
      }
      climb(57,2);
      walk('DDRRRRRRURURU');
      at(0x61fe,48,30);
      assert.deepEqual(events.slice(e),[0x59,0x32,4,4,0x47]);
      assert.deepEqual(transfers.slice(t),[0x5b6,0x5c1,0x5c5]);
      check(0,0xe5);
      after47({ram,call,events,battles,transfers:moves,arrivals:transfers,at,walk,inventory,
        initialCounts:counts,bag,prior:ram[0xc2f8]>>4,menu,onPass(){
          dialogue.delete(0x2d00);
          route48({ram,call,after42:true,itemSlot:1,checkLocks:true,checkSearch:true});
          const finalBag=bag.slice();
          finalBag.set([0x79,0xfe],2);
          assert.deepEqual(ram.slice(0xc2b9,0xc2d9),finalBag);
          assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory([6,6,6,6,5,6,6,5,0,0,1,0,0,1]));
          const snapshot=ram.slice(), state=call.save();
          for(const chests of [[],[4],[7],[4,7],[7,4]]){
            for(const talks of [0,1,2,3]){
              ram.set(snapshot);
              call.restore(state);
              battles.length=0;
              route08({ram,call,after48:true,chests,talks});
              const total=Math.min(59,57+chests.length+talks);
              assert.deepEqual(battles,[3]);
              assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory([
                total-49-chests.length,7,7,6,chests.includes(4)?7:6,7,7,chests.includes(7)?7:6,0,1,1,0,0,1]));
              assert.deepEqual(ram.slice(0xc2b9,0xc2d9),finalBag);
              const race=chests.join() === '4,7' && talks===0;
              const gate=race && ram.slice(),gateState=race && call.save();
              for(let i=0;i<(race?4:1);i++){
                if(i){
                  ram.set(gate);
                  call.restore(gateState);
                }
                events.length=moves.length=battles.length=0;
                control.skipDialogue=true;
                walk('U');
                assert.equal(events.at(-1),0x4a);
                if(total===59)at(0x61fe,23,29);
                else at(0x559f,40,2);
                assert.deepEqual(moves,total===59?[0x61c]:[]);
                if(!race)continue;
                raceTo67({ram,call,walk,at,events,transfers:moves,calls,battles,control,i,initialMoney:0,state01:15,
                  checkInventory:(counts,n)=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),
                    inventory([8,...counts,n,n,n,n,0,1,1,0,0,1]))});
                assert.deepEqual(ram.slice(0xc2b9,0xc2d9),finalBag);
              }
              control.skipDialogue=true;
            }
          }
          dialogue.add(0x2d00);
        }});
    }
  }
});
