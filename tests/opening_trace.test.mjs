import {lcdComparison} from './lcd-helper.mjs';
import {interruptedWalk,advanceConversationStep,frontSpeaker,reserveTalk,advanceTalk,openingInput,sampleInput,requestTalk,leaderName,openingLine} from '../docs/reference/talk.mjs';
import {drawNpcMove,openingField} from '../docs/reference/field.mjs';
import {nativeDraws,nativeWalk,nativeSpeakers,nativeTalk} from './talk-helper.mjs';

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons,fieldSnapshot,talkFrame} from '../docs/reference/opening.mjs';

const rom='w/roms/SaGa2.gb', modulePath='w/build/opening_trace.wasm';
const localTrace={
  skip:!existsSync(rom)||!existsSync(modulePath)?'Requires local ROM and sh tools/build_reference.sh --trace':false
};
test('Rev 0 opening: dialogue selection precedes NPC occupancy transfer',localTrace,async t=>{
  const frames=[],expected=[];
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:31,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  for(const start of [12879,12880]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    for(let f=1;f<12879;f++)assert.ok(gb.frame(openingButtons(f,start)));
    // FF89, event number/type, slot 0 Y offset, occupancy at (31,20) and (31,21).
    const sample=()=>[gb.input_flags(),r[0x442],r[0x443],r[0x603],r[0x151f]>>7,r[0x155f]>>7];
    let previous=sample();
    assert.deepEqual(previous,[0,255,255,0,1,0]);
    const writes=[],branches=[];
    for(let f=12879;f<=12882;f++){
      if(f===start+2){
        frames.push(r.slice());
        expected.push(start===12879?0:-1);
        const speaker=frontSpeaker(r);
        assert.equal(speaker.slot??-1,expected.at(-1),'A '+start);
        const talk=reserveTalk(openingField(project.files),project.files.get('events/4833.json'),[leaderName(r)],speaker);
        assert.equal(talk?.event.number,expected.at(-1)===0?8:undefined);
      }
      gb.begin_frame(openingButtons(f,start));
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        const current=sample();
        current.forEach((value,index)=>{
          if(value!==previous[index])writes.push([f,pc,index,value]);
        });
        if(f===start+2 && [0x3039,0x3071,0x3074,0x3183,0x314d].includes(pc))branches.push(pc);
        previous=current;
      }
    }
    const early=start===12879;
    assert.deepEqual(branches,early?[0x3039,0x3071,0x3074,0x3183]:[0x3039,0x3071,0x314d]);
    assert.deepEqual(writes,[
      [start+1,0x1761,0,1],
      ...(early?[[12881,0x30d2,1,8],[12881,0x30d6,2,1]]:[]),
      [12881,0x34f9,3,1],[12881,0x354b,4,0],[12881,0x355d,5,1],
      ...(early?[]:[[12882,0x34d8,3,2]])
    ]);
  }
  assert.deepEqual(nativeSpeakers(t,frames),expected);
});

test('Rev 0 opening: dialogue follows the incoming NPC before its base X changes',localTrace,async t=>{
  const frames=[],expected=[];
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  for(let start=12907;start<=12924;start++){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const occupied=()=>[r[0x1560]>>7,r[0x155f]>>7];
    const selected=start>=12908;
    const path=[];
    for(let f=1;f<=talkFrame;f++){
      const input=openingButtons(f,start);
      if(f<12909||f>start+2){
        assert.ok(gb.frame(input));
        continue;
      }
      if(f===start+2){
        frames.push(r.slice());
        expected.push(selected?0:-1);
        const speaker=frontSpeaker(r);
        assert.equal(speaker.slot??-1,expected.at(-1),'A '+start);
        const talk=reserveTalk(openingField(project.files),project.files.get('events/4833.json'),[leaderName(r)],speaker);
        assert.equal(talk?.event.number,expected.at(-1)===0?8:undefined);
      }
      gb.begin_frame(input);
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(f!==start+2)continue;
        if([0x3039,0x3071,0x314d,0x3183,0x30d2,0x30d6].includes(pc))path.push(pc);
        if(pc===0x3071){
          const {x,y,slots,offsets}=fieldSnapshot(gb);
          assert.deepEqual([x,y],[31,20]);
          assert.deepEqual(occupied(),selected?[0,1]:[1,0]);
          assert.deepEqual([slots[0].x,slots[0].y,offsets[0].dx,offsets[0].dy],
            f===12926?[31,21,0,0]:[32,21,12909-f,0]);
        }
      }
      assert.deepEqual(occupied(),[0,1]);
      assert.deepEqual([r[0x443],r[0x442]],selected&&f===start+2?[1,8]:[255,255]);
    }
    assert.deepEqual(path,selected?[0x3039,0x3071,0x3183,0x30d2,0x30d6]:[0x3039,0x3071,0x314d]);
    const state=fieldSnapshot(gb);
    assert.deepEqual([state.type,state.event],selected?[1,8]:[255,255]);
  }
  assert.deepEqual(nativeSpeakers(t,frames),expected);
});

test('Rev 0 opening: releasing event 01:08 continues the interrupted NPC step',localTrace,async t=>{
  const native=nativeWalk(t);
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  for(const [start,close] of [[12908,0],[12908,13140],[12908,13200],[12915,13200],[12922,13200]]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const frozen=start-12906;
    const resume=close?close+8:Infinity;
    const arrival=resume+16-frozen;
    const writes=[],keys=[],samples=[];
    let model,seed;
    const bystanders=[];
    for(let f=1;f<=Math.min(13222,arrival);f++){
      const input=close&&f>=close&&f<close+4?1:openingButtons(f,start);
      if(f===start+2){
        const {slots,offsets}=fieldSnapshot(gb);
        const talk=reserveTalk(openingField(project.files),project.files.get('events/4833.json'),[leaderName(r)],frontSpeaker(r));
        seed=interruptedWalk(slots[0],offsets[0]);
        model={talk,walk:{...seed}};
        if(start===12908)for(const slot of [2,3]){
          const step=interruptedWalk(slots.find(s=>s.slot===slot),offsets[slot]);
          bystanders.push({slot,seed:step,talk:{...talk},walk:{...step},samples:[]});
        }
      }
      if(model){
        keys.push(input);
        advanceConversationStep(model,input);
      }
      if(f===resume){
        const sample=()=>[r[0x442],r[0x443],r[0x600],r[0x601]];
        let prev=sample();
        gb.begin_frame(input);
        for(let i=0;;i++){
          const pc=gb.step();
          if(pc<0)break;
          assert.ok(i<100000);
          const current=sample();
          if(current.some((value,index)=>value!==prev[index]))writes.push([pc,...current]);
          prev=current;
        }
      }else assert.ok(gb.frame(input));
      if(f<start+2)continue;
      const {type,event,slots,offsets}=fieldSnapshot(gb);
      assert.deepEqual([type,event],f<resume?[1,8]:[255,255]);
      assert.deepEqual([r[0x1560]>>7,r[0x155f]>>7],[0,1]);
      const w=model.walk;
      assert.deepEqual([w.x,w.y,w.dx,w.dy,w.targetX,w.targetY,model.talk.phase!=='field'],
        [slots[0].x,slots[0].y,offsets[0].dx,offsets[0].dy,31,21,event!==255],'frame '+f);
      samples.push(slots[0].x,slots[0].y,offsets[0].dx,offsets[0].dy,31,21,Number(event!==255));
      for(const p of bystanders){
        if(!p.walk.dx&&!p.walk.dy)continue;
        advanceConversationStep(p,input);
        const slot=slots.find(s=>s.slot===p.slot),offset=offsets[p.slot];
        const {x,y,dx,dy,targetX,targetY}=p.walk;
        assert.deepEqual([x,y,dx,dy],[slot.x,slot.y,offset.dx,offset.dy],'slot '+p.slot+' frame '+f);
        assert.ok(r[0x1000+64*targetY+targetX]&128);
        p.samples.push(slot.x,slot.y,offset.dx,offset.dy,targetX,targetY,Number(event!==255));
      }
      const distance=frozen+Math.max(0,f-resume+1);
      assert.deepEqual([slots[0].x,slots[0].y,offsets[0].dx],f===arrival?[31,21,0]:[32,21,-distance]);
    }
    assert.deepEqual(native(seed,model.talk.glyphs.length,keys),Buffer.from(samples));
    for(const p of bystanders){
      assert.deepEqual(native(p.seed,p.talk.glyphs.length,keys.slice(0,p.samples.length/7)),Buffer.from(p.samples));
    }
    if(close)assert.deepEqual(writes,[
      [0x3cad,255,1,32,256-frozen],[0x3cb0,255,255,32,256-frozen],
      ...(frozen===16?[[0x3511,255,255,32,255],[0x351a,255,255,31,255],[0x3526,255,255,31,0]]:[[0x34dc,255,255,32,255-frozen]])
    ]);
  }
});

test('Rev 0 opening: dialogue suspends field updates for all four NPCs',localTrace,async t=>{
  const frames=[],expected=[];
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  function varySlotCursor(r){
    // Restore the same frame boundary for each independent trial.
    const memory=new Uint8Array(gb.memory.buffer),saved=memory.slice();
    const table=project.files.get('banks/0F.bin');
    let selected=0;
    for(let cursor=0;cursor<=256;cursor++){
      memory.set(saved);
      r[0xa0]=cursor&255;
      if(cursor===256){r[0xa0]=3;r[0x181d]|=128;}
      const model=r.slice();
      frames.push(model.slice());
      const draw=drawNpcMove(model,table);
      assert.ok(gb.frame(0));
      const cursors=m=>[m[0xa1],m[0xa0],...m.slice(0xc0,0xd0)];
      assert.deepEqual(cursors(model),cursors(r));
      expected.push(draw.slot+1,(draw.direction??-1)+1,...cursors(r));
      if(draw.slot===1){
        assert.equal(draw.direction,3);
        if(cursor<256)selected++;
      }
      const move=draw.slot===1&&cursor<256;
      assert.deepEqual([r[0x611],r[0x181c]>>7,r[0x181d]>>7],
        [Number(move),Number(!move),Number(move||cursor===256)]);
    }
    assert.equal(selected,16);
    memory.set(saved);
  }
  function replay(talk,close){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const resume=talk?(close?close+8:Infinity):12911;
    const log=[];
    let frozen,counter;
    const draws=[],changes=[];
    const occupancy=()=>[r[0x614],r[0x611],r[0x181c],r[0x181d]];
    for(let f=1;f<=Math.min(resume+24,13232);f++){
      const input=close&&f>=close&&f<close+4?1:openingButtons(f,talk?12908:0);
      if(f<12910){assert.ok(gb.frame(input));continue;}
      if(!talk&&f===12911)varySlotCursor(r);
      gb.begin_frame(input);
      const calls=[];
      let draw,model,prev=occupancy();
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(pc===0x3249){
          frames.push(r.slice());
          model=r.slice();
          draw=drawNpcMove(model,project.files.get('banks/0F.bin'));
          if(draw)draws.push([f-resume,draw.slot,draw.direction]);
        }
        if(pc===0x344b){
          const cursors=m=>[m[0xa1],m[0xa0],...m.slice(0xc0,0xd0)];
          assert.deepEqual(cursors(model),cursors(r));
          if(draw?.direction!==undefined)assert.equal(r[0x47e],draw.direction);
          expected.push((draw?.slot??-1)+1,(draw?.direction??-1)+1,...cursors(r));
        }
        if(f===resume+24){
          const next=occupancy();
          if(next.some((v,i)=>v!==prev[i]))changes.push([pc,...next]);
          prev=next;
        }
        if([0x3249,0x16b,0x344b].includes(pc))calls.push(pc);
      }
      const slots=r.slice(0x600,0x640);
      if(f===12910){
        frozen=slots;
        counter=r[0x4ff];
        assert.deepEqual([slots[1],slots[17],slots[33],slots[49]],[254,0,4,248]);
        continue;
      }
      if(f<resume){
        assert.deepEqual(calls,[]);
        assert.deepEqual(slots,frozen);
        assert.equal(r[0x4ff],(counter+f-12910)&255);
        continue;
      }
      assert.equal(calls[0],0x3249);
      assert.equal(calls.at(-1),0x344b);
      // Slot 0 turns toward the player during dialogue. Compare the three bystanders.
      log.push({calls,bystanders:slots.slice(16)});
    }
    if(Number.isFinite(resume)){
      assert.deepEqual(draws,[[0,9,undefined],[2,4,undefined],[18,10,undefined],[20,8,undefined],[24,1,3]]);
      assert.deepEqual(changes,[
        [0x32c5,1,0,148,18],[0x34f5,1,1,148,18],[0x353a,0,1,148,18],
        [0x354b,0,1,20,18],[0x355d,0,1,20,146]
      ]);
    }
    return log;
  }
  const baseline=replay(false,0);
  assert.deepEqual([baseline[0].bystanders[17],baseline[0].bystanders[33]],[5,247]);
  assert.equal(baseline.findIndex(row=>row.bystanders[1]!==0),24);
  assert.equal(baseline[24].bystanders[1],1);
  assert.deepEqual(replay(true,0),[]);
  for(const close of [13140,13200])assert.deepEqual(replay(true,close),baseline);
  assert.deepEqual(nativeDraws(t,project.files.get('banks/0F.bin'),frames),Buffer.from(expected));
});

test('Rev 0 opening: Start and Select suspend all four slots until B returns to the field',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=project.assemble();
  function replay(button,close){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const resume=button?(close?close+25:Infinity):12910;
    const log=[];
    let frozen;
    for(let f=1;f<=Math.min(resume+95,13320);f++){
      const input=close&&f>=close&&f<close+5?2:openingButtons(f,12908,button);
      if(f<=12909){
        assert.ok(gb.frame(input));
        if(f===12909){
          frozen=r.slice(0x600,0x640);
          assert.deepEqual([1,17,33,49].map(i=>frozen[i]),[255,0,3,249]);
        }
        continue;
      }
      gb.begin_frame(input);
      const calls=[];
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if([0x3249,0x16b,0x344b].includes(pc))calls.push(pc);
      }
      const slots=r.slice(0x600,0x640);
      if(f<resume){
        assert.deepEqual(calls,[],String(f));
        assert.deepEqual(slots,frozen,String(f));
      }else{
        assert.equal(calls[0],0x3249);
        assert.equal(calls.at(-1),0x344b);
        log.push({calls,slots});
      }
    }
    return log;
  }
  const baseline=replay(0,0);
  assert.equal(baseline.findIndex(row=>row.slots[17]!==0),25);
  assert.deepEqual(replay(8,0),[]);
  for(const [button,close] of [[8,13141],[4,13140],[8,13200],[4,13200]]){
    assert.deepEqual(replay(button,close),baseline);
  }
});

test('Rev 0 opening: menu dispatch, B branches and field VRAM transfers',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const image=project.assemble();
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  // Banked PCs use bank * 65536 + CPU address. Sample DE and BC at CALL 00AC.
  const points=new Set([
    0x303c,0x303e,0x3041,0x3043,0x31c5,0x31e1,0x1a1,0x1a4,
    0x15000,0x15471,0x15003,0x15f51,0x1513e,0x15143,0x15159,0x15160,
    0x31d6,0x1ec2,0x31f2,0x31f9,0x363f,0x366f,0x31fc,0x1f23,0x31ff,0x3249,0x344b
  ]);
  for(const button of [8,4]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    const path=[],copies=[];
    for(let f=1;f<=13225;f++){
      const input=f>=13200&&f<13205?2:openingButtons(f,12908,button);
      if(f!==12910&&f<13200){assert.ok(gb.frame(input));continue;}
      gb.begin_frame(input);
      for(let i=0;;i++){
        const bank=gb.rom_bank();
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        const address=pc>=0x4000&&pc<0x8000?bank*65536+pc:pc;
        if(!points.has(address))continue;
        if(address===0x366f)copies.push([f,gb.destination(),gb.byte_count()]);
        else path.push([f,address]);
      }
    }
    const start=button===8;
    const at=(frame,...pcs)=>pcs.map(pc=>[frame,pc]);
    assert.deepEqual(path,[
      ...at(12910,0x303c,0x303e,...(start?[0x3041,0x3043,0x31e1,0x1a1,0x15000,0x15471]:[0x31c5,0x1a4,0x15003,0x15f51])),
      ...at(13203,0x1513e,0x15143,start?0x15160:0x15159),
      ...at(13213,...(start?[0x31f2]:[0x31d6,0x1ec2]),0x31f9,0x363f),
      ...at(13223,0x31fc,0x1f23),
      ...at(13225,0x31ff,0x3249,0x344b)
    ]);
    assert.deepEqual(copies,Array.from({length:5},(_,i)=>[13213+2*i,0x8100+i*256,256]));
  }
});

test('Rev 0 opening: each map image adds two frames to menu return',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const {images,imageAddress}=project.files.get('maps/4833.json');
  assert.equal(imageAddress,0x4846);
  assert.equal(images.length,5);
  const image=project.assemble();
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const cart=new Uint8Array(gb.memory.buffer,gb.image(),image.length);
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  let baseline;
  for(const button of [8,4]){
    for(let n=0;n<=6;n++){
      cart.set(image);
      assert.ok(gb.boot());
      for(let f=1;f<13200;f++)assert.ok(gb.frame(openingButtons(f,12908,button)));
      // Change only the running copy after placements have already been decoded.
      assert.equal(ram[0x459]+256*ram[0x45a],imageAddress);
      const at=6*0x4000+imageAddress;
      assert.equal(cart[at+5],255);
      if(n<5)cart[at+n]=255;
      if(n===6)cart[at+5]=cart[at];
      const frozen=ram.slice(0x600,0x640);
      baseline??=frozen;
      assert.deepEqual(frozen,baseline);
      const path=[],copies=[];
      for(let f=0;f<=15+2*n;f++){
        gb.begin_frame(f<5?2:0);
        for(let i=0;;i++){
          const pc=gb.step();
          if(pc<0)break;
          assert.ok(i<100000);
          if(pc===0x366f)copies.push([f,gb.destination(),gb.byte_count()]);
          if([0x363f,0x31fc,0x3249,0x344b].includes(pc))path.push([pc,f]);
        }
        if(f<15+2*n)assert.deepEqual(ram.slice(0x600,0x640),frozen);
      }
      assert.deepEqual(copies,Array.from({length:n},(_,i)=>[13+2*i,0x8100+i*256,256]));
      assert.deepEqual(path,[[0x363f,13],[0x31fc,13+2*n],[0x3249,15+2*n],[0x344b,15+2*n]]);
      assert.equal(ram[0x601],254);
    }
  }
});

test('Rev 0 opening: placement flag gates graphics reload but not the later placement scan',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const image=project.assemble();
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const cart=new Uint8Array(gb.memory.buffer,gb.image(),image.length);
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const {address,imageAddress}=project.files.get('maps/4833.json');
  const header=6*0x4000+address, list=6*0x4000+imageAddress;
  const points=new Set([0x338a,0x363f,0x3652,0x366f,0x3397,0x343d,0xcd3,0x1909,0x333c,0x3368,
    0x31d9,0x31dd,0x31df,0x31f2,0x31f6,0x31f9,0x31fc,0x1f23,0x31ff,0x3249,0x344b]);
  function trace(input){
    gb.begin_frame(input);
    const pcs=[];
    for(let i=0;;i++){
      const pc=gb.step();
      if(pc<0)return pcs;
      assert.ok(i<100000);
      if(points.has(pc))pcs.push(pc);
    }
  }
  const refresh=[0xcd3,0x1909,0x333c];
  // Unmodified map loads five graphics before the same event command.
  cart.set(image);
  assert.ok(gb.boot());
  for(let f=1;f<=12860;f++){
    const input=openingButtons(f);
    if(f===12857)assert.deepEqual(trace(input).slice(0,3),refresh);
    else if(f===12859)assert.deepEqual(trace(input).slice(0,2),[0x3368,0x3397]);
    else assert.ok(gb.frame(input));
  }
  assert.equal(fieldSnapshot(gb).slots.length,4);
  for(const button of [8,4]){
    for(const [enabled,empty] of [[true,true],[false,true],[false,false]]){
      cart.set(image);
      assert.ok(gb.boot());
      for(let f=1;f<13200;f++){
        // After boot, before the map header is read. No change to Files or WRAM.
        if(f===12775){
          if(!enabled)cart[header+3]&=0x7f;
          if(empty)cart.fill(255,list,list+2); // terminate both lists
        }
        const input=openingButtons(f,12908,button);
        if(f===12816){
          assert.deepEqual(trace(input),enabled?[0x338a,0x363f,0x3652,0x3397,0x343d]:[0x338a,0x343d]);
          assert.equal(fieldSnapshot(gb).slots.length,0);
        }else if(f===12847){
          assert.deepEqual(trace(input).slice(0,3),refresh);
        }else if(f===12849){
          assert.deepEqual(trace(input).slice(0,2),[0x3368,0x3397]);
        }else assert.ok(gb.frame(input));
      }
      assert.equal(ram[0x452],enabled?128:0);
      assert.equal(fieldSnapshot(gb).slots.length,empty?0:4);
      const branch=button===8?[0x31f2,0x31f6]:[0x31d9,0x31dd,...(enabled?[0x31df]:[])];
      for(let f=0;f<=15;f++){
        const path=trace(f<5?2:0);
        if(f===13)assert.deepEqual(path,[...branch,...(enabled?[0x31f9,0x363f,0x3652]:[]),0x31fc,0x1f23]);
        else assert.deepEqual(path,f===15?[0x31ff,0x3249,0x344b]:[]);
      }
    }
  }
});

test('Rev 0 opening: event 10 clears the whole field occupancy before rebuilding it',localTrace,async()=>{
  const image=readFileSync(rom);
  const project=await importProject(new Blob([image]));
  const rows=project.files.get('npc/4833.json');
  assert.deepEqual(rows[4].condition,{id:0,min:2,max:2});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const map=ram.subarray(4096);
  const cell=({x,y})=>y*64+x;
  const player=cell({x:31,y:19});
  const cells=rows.map(cell);
  const setState=n=>{ram[0x2f6]=(n<<4)|(ram[0x2f6]&15);};
  // The last two trials bracket the conditional row read across frames 12860 and 12861.
  for(const [before,after,change] of [[0,0,0],[2,2,12857],[2,0,12857],[0,2,12857],[0,2,12860],[0,2,12861]]){
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    for(let f=1;f<12857;f++){
      if(f===12775&&before)setState(before);
      assert.ok(gb.frame(openingButtons(f)));
    }
    const active=n=>cells.slice(0,n===2?5:4);
    const old=active(before), next=active(change<=12860?after:before);
    assert.deepEqual(fieldSnapshot(gb).slots.map(cell),old);
    const expected=map.slice();
    const watched=[player,...cells];
    const writes=[];
    for(let f=12857;f<=12861;f++){
      if(f===change)setState(after);
      gb.begin_frame(openingButtons(f));
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        for(const pos of watched){
          if(map[pos]===expected[pos])continue;
          assert.equal(map[pos]^expected[pos],128);
          expected[pos]=map[pos];
          writes.push([f,pc,pos,map[pos]>>7]);
        }
      }
      assert.deepEqual(map,expected);
    }
    assert.deepEqual(writes,[
      [12857,0x3348,player,0],
      ...old.sort((a,b)=>a-b).map(pos=>[12858,0x3348,pos,0]),
      ...next.map(pos=>[12860,0x32f7,pos,1]),
      [12861,0x3384,player,1]
    ]);
    assert.deepEqual(fieldSnapshot(gb).slots.map(cell),next);
  }
});

test('Rev 0 event 10: bit 7 is cleared in address order even outside NPC rows',localTrace,async()=>{
  const image=readFileSync(rom);
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
  assert.ok(gb.boot());
  for(let f=1;f<12857;f++)assert.ok(gb.frame(openingButtons(f)));
  const map=new Uint8Array(gb.memory.buffer,gb.work_ram()+4096,4096);
  let terrain,cleared=0;
  for(let f=12857;f<=12859;f++){
    gb.begin_frame(openingButtons(f));
    for(let i=0;;i++){
      const pc=gb.step();
      if(pc<0)break;
      assert.ok(i<100000);
      if(pc===0x333c){
        terrain=map.map(v=>v&127);
        for(let j=0;j<map.length;j++)map[j]|=128;
      }
      if(terrain && cleared<map.length && !(map[cleared]&128)){
        assert.equal(pc,0x3348);
        assert.equal(map[cleared],terrain[cleared]);
        cleared++;
        if(cleared<map.length)assert.equal(map[cleared],terrain[cleared]|128);
      }
    }
  }
  assert.equal(cleared,4096);
  assert.deepEqual(map,terrain);
});

test('Rev 0 event 10: held direction resumes before the first A repeat',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  // Inclusive input intervals. Expected first free step and first 01:08 reservation.
  const trials=[
    [[],0,0],
    [[[12857,12859]],0,0],
    [[[12857,12861]],0,0],
    [[[12857,12862]],12863,0],
    [[[12857,12867]],12863,0],
    [[[12861,12862]],12863,0],
    [[[12862,12863]],12864,12864],
    [[[12863,12867]],12865,12865],
    [[[12857,12859],[12861,12867]],12863,0],
    [[[12857,12859],[12862,12867]],12864,12864]
  ];
  for(const front of [false,true]){
    if(front)Object.assign(project.files.get('npc/4833.json')[0],{x:31,y:20});
    const image=project.assemble();
    new Uint8Array(gb.memory.buffer,gb.image(),image.length).set(image);
    assert.ok(gb.boot());
    // Suppress the usual scripted Down so that only the test inputs reach the field.
    for(let f=1;f<12857;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):0));
    const memory=new Uint8Array(gb.memory.buffer),snapshot=memory.slice();
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    for(const button of front?[128,1]:[128]){
      for(const [intervals,step,talk] of trials){
        memory.set(snapshot);
        const label=JSON.stringify({front,button,intervals});
        const changes=[],searches=[];
        let firstCheck=0,firstStep=0,reserved=0,flags=gb.input_flags();
        assert.equal(flags,0);
        for(let f=12857;f<=12870;f++){
          gb.begin_frame(intervals.some(([a,b])=>a<=f&&f<=b)?button:0);
          for(let i=0;;i++){
            const pc=gb.step();
            if(pc<0)break;
            assert.ok(i<100000);
            if(flags!==gb.input_flags()){
              flags=gb.input_flags();
              changes.push([f,pc,flags]);
            }
            if(pc===0x3039)firstCheck||=f;
            if(pc===0x3071)searches.push(f);
            if(pc===0x3183)assert.equal(ram[0x151f]>>7,Number(front),label);
          }
          const state=fieldSnapshot(gb);
          if(state.y===20)firstStep||=f;
          if(state.type===1&&state.event===8)reserved||=f;
        }
        assert.deepEqual(changes,intervals.flatMap(([a,b])=>[[a+1,0x1761,button],[b+1,0x1761,0]]),label);
        assert.equal(firstCheck,12863,label);
        assert.equal(firstStep,front?0:step,label);
        assert.equal(reserved,button===1?talk:0,label);
        assert.deepEqual(searches,button===1&&talk?[talk]:[],label);
      }
    }
  }
});

test('Rev 0 field: filtered joypad, whole-mask changes and delayed repeats',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  const r=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const A=1,down=128,both=A|down;
  for(const front of [false,true,"fixed"]){
    if(front)Object.assign(project.files.get('npc/4833.json')[0],{x:31,y:20});
    memory.set(project.assemble(),gb.image());
    if(front==="fixed"){
      const first=project.files.get('npc/4833.json')[0];
      memory[gb.image()+6*0x4000+first.pc+5]|=128;
    }
    assert.ok(gb.boot());
    for(let f=1;f<12857;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):0));
    const snapshot=memory.slice();
    function run(input,end=12868){
      memory.set(snapshot);
      assert.equal(r[0x775],A);
      const actions=[],checks=[],talks=[],samples=[];
      let moved=0;
      for(let f=12857;f<=end;f++){
        gb.begin_frame(input(f));
        for(let i=0;;i++){
          const pc=gb.step();
          if(pc<0)break;
          assert.ok(i<100000);
          if(pc===0x1761){
            const [now,last,older,oldest]=r.subarray(0x770,0x774);
            assert.equal(gb.input_flags(),now&last&(older|oldest));
            if(gb.input_flags())samples.push(f);
          }
          if(pc===0x47c||pc===0x485||pc===0x48e){
            actions.push([f,pc,gb.input_action(),r[0x774],r[0x775]]);
          }
          if(pc===0x3071)checks.push(f);
          if(pc===0x30d6&&r[0x443]===1&&r[0x442]===8)talks.push(f);
        }
        if(fieldSnapshot(gb).y===20)moved||=f;
      }
      return {actions,checks,talks,samples,moved};
    }
    if(front==="fixed"){
      const held=run(()=>A,12901);
      assert.deepEqual(held.checks,[12892]);
      assert.deepEqual(held.talks,[12892]);
      continue;
    }
    for(const button of [A,down,both]){
      const tap=run(f=>f===12862?button:0);
      assert.deepEqual(tap.samples,[]);
      assert.deepEqual(tap.checks,[]);
      assert.equal(tap.moved,0);
    }
    for(const initial of [0,A,down]){
      const result=run(f=>f<12862?initial:both);
      assert.deepEqual(result.actions[0],initial===A?[12863,0x47c,0,29,A]:[12863,0x48e,initial,30,A]);
      const walking=!front&&initial===down;
      if(!walking)assert.deepEqual(result.actions[1],[12864,0x48e,both,30,initial]);
      assert.deepEqual(result.checks,walking?[]:[12864]);
      assert.deepEqual(result.talks,front?[12864]:[]);
      assert.equal(result.moved,front?0:walking?12863:12864);
    }
    const held=run(()=>A,12901);
    assert.deepEqual(held.actions.filter(row=>row[2]),[[12892,0x485,A,5,A],[12897,0x485,A,5,A]]);
    assert.deepEqual(held.checks,[12892,12897]);
    assert.deepEqual(held.talks,[]);
  }
});

async function fixedSpeaker(){
  const project=await importProject(new Blob([readFileSync(rom)]));
  const first=project.files.get('npc/4833.json')[0];
  Object.assign(first,{x:31,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  memory[gb.image()+6*0x4000+first.pc+5]|=128; // Keep the speaker in front.
  assert.ok(gb.boot());
  for(let f=1;f<12856;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):0));
  const ptr=gb.frame(0);
  const lcd=memory.subarray(ptr,ptr+160*144);
  const snapshot=memory.slice();
  return {gb,memory,lcd,snapshot,files:project.files};
}

test('Rev 0 dialogue 01:08: text speed, release barriers and field return',localTrace,async t=>{
  const {gb,memory,lcd,snapshot,files}=await fixedSpeaker();
  const native=nativeTalk(t),field=openingField(files);
  function run(input,end){
    memory.set(snapshot);
    const keys=[],observed=[],predicted=[],state=openingInput();
    const name=leaderName(memory.subarray(gb.work_ram()));
    let talk;
    const waits=[],accepted=[],polls=[],returns=[],checks=[],screens=[];
    for(let f=12857;f<=end;f++){
      let flags=0;
      keys.push(input(f));
      const buttons=sampleInput(state,keys.at(-1));
      assert.equal(buttons,gb.input_flags());
      if(talk)predicted.push(advanceTalk(talk,buttons));
      else{
        if(requestTalk(state,buttons))talk=reserveTalk(field,files.get('events/4833.json'),[name]);
        predicted.push(talk?32:0);
      }
      gb.begin_frame(keys.at(-1));
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(pc===0x30d6){
          assert.equal(f,12864);
          flags|=32;
          assert.equal(talk.event.number,8);
          assert.equal(talk.glyphs.length,16);
        }
        if(pc===0x8ef)flags|=1;
        if(pc===0xcc2)flags|=2;
        if(pc===0xccb)flags|=4;
        if(pc===0xcd0)flags|=8;
        if(f>12864&&pc===0x3039)flags|=16;
        if(pc===0xcc2)waits.push(f);
        if(pc===0xccb)polls.push(f);
        if(pc===0xcd0)accepted.push([f,gb.input_action()]);
        if(f>12864&&pc===0x3cb0)returns.push(f);
        if(f>12864&&pc===0x3039)checks.push(f);
      }
      observed.push(flags);
      if(f===12864)assert.equal(fieldSnapshot(gb).event,8);
      if(f===12905||f===13180)screens.push(lcd.slice());
    }
    for(const [i,v] of predicted.entries())assert.equal(v,observed[i],'JS frame '+(12857+i)+' end '+end);
    assert.deepEqual(native(talk.glyphs.length,keys,6,0,true),observed);
    return {waits,accepted,polls,returns,checks,screens};
  }
  for(const again of [12925,12926,12927]){
    const result=run(f=>Number(f>=12862&&f<=12900||f>=12920&&f<12924||f>=again),12928);
    assert.deepEqual(result.returns,[12928]);
  }
  const held=run(f=>Number(f>=12862),13180);
  assert.deepEqual(held.waits,[12884]);
  assert.deepEqual(held.polls,[]);
  assert.deepEqual(held.returns,[]);
  const open=f=>Number(f>=12862&&f<=12868);
  for(const [button,length,wait] of [[0,0,13064],[1,100,12888],[2,20,13083],[2,40,13103],
    [2,80,13143],[2,100,13163],...[4,8,16,32,64,128].map(b=>[b,100,13064])]){
    const result=run(f=>f>=12872&&f<12872+length?button:open(f),13180);
    assert.deepEqual(result.waits,[wait]);
    assert.deepEqual(result.returns,[]);
    assert.deepEqual(result.screens[1],held.screens[1]);
    if(!button)assert.notDeepEqual(result.screens[0],held.screens[0]);
  }
  for(const [button,length] of [[1,1],[1,2],[1,20],...[1,2,4,8,16,32,64,128].map(b=>[b,4])]){
    const resume=12924+length;
    const result=run(f=>f>=12920&&f<12920+length?button:Number(f>=12862&&f<=12900),
      length===1?12960:resume);
    assert.deepEqual(result.waits,[12884]);
    assert.equal(result.polls[0],12903);
    assert.deepEqual(result.accepted,length===1?[]:[[12922,button]]);
    assert.deepEqual(result.returns,length===1?[]:[resume]);
    assert.deepEqual(result.checks,result.returns);
  }
});

test('Rev 0 dialogue 01:08: per-character counter, A/B priority and input masks',localTrace,async t=>{
  const {gb,memory,lcd,snapshot,files}=await fixedSpeaker();
  const native=nativeTalk(t),field=openingField(files);
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  function trace(button,mask=0,speed=6){
    memory.set(snapshot);
    const talk=reserveTalk(field,files.get('events/4833.json'),[leaderName(ram)]);
    const keys=[],expected=[],actual=[];
    let entries=0,loads=0,holds=0,waits=0,counter=0;
    const screens=[];
    for(let f=12857;f<=13200;f++){
      if(f===12868){
        assert.equal(ram[0x765],0);
        assert.equal(ram[0x31b],6);
        if(mask)ram[0x765]=mask;
        if(speed!==6)ram[0x31b]=speed;
      }
      if(f>12864){
        keys.push(gb.input_flags());
        expected.push(0);
        actual.push(advanceTalk(talk,keys.at(-1),speed,mask));
      }
      gb.begin_frame(f>=12872&&f<12972?button:Number(f>=12862&&f<=12868));
      for(let i=0;;i++){
        const pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(pc===0x8ef){entries++;expected[expected.length-1]|=1;}
        if(pc===0x901){
          loads++;
          counter=(speed*2)&255;
          assert.equal(gb.byte_count()>>8,counter);
        }
        if(pc===0x912){
          holds++;
          assert.equal(gb.input_flags()&2,2);
          assert.equal(gb.byte_count()>>8,++counter);
        }
        if(pc===0x916){
          waits++;
          assert.equal(gb.byte_count()>>8,--counter);
        }
        if(pc===0xcc2){
          expected[expected.length-1]|=2;
          assert.deepEqual(actual,expected);
          assert.deepEqual(native(talk.glyphs.length,keys,speed,mask),expected);
          assert.equal(entries,16);
          return {summary:[f,loads,holds,waits],screens};
        }
      }
      if(f>=12872&&f<12888)screens.push(lcd.slice());
    }
    assert.fail('Dialogue did not reach the input wait');
  }
  const fast=trace(1),both=trace(3);
  assert.deepEqual(fast.summary,[12888,1,0,4]);
  assert.deepEqual(both,fast);
  assert.deepEqual(trace(0).summary,[13064,15,0,180]);
  assert.deepEqual(trace(2).summary,[13163,15,99,279]);
  // Synthetic settings, including the pair of values written by event 4A.
  assert.deepEqual(trace(3,1).summary,[13175,16,99,291]);
  assert.deepEqual(trace(3,2).summary,fast.summary);
  assert.deepEqual(trace(2,2).summary,[13064,15,0,180]);
  assert.deepEqual(trace(3,3).summary,[13076,16,0,192]);
  for(const speed of [0,1,2,128,129]){
    const delay=(2*speed)&255;
    assert.deepEqual(trace(0,0,speed).summary,[12884+15*delay,delay?15:0,0,15*delay]);
  }
});

test('Rev 0 dialogue 01:E8: event 4A fixes text waits until startup clears RAM',localTrace,async()=>{
  const {gb,memory}=await fixedSpeaker();
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const settings=()=>[ram[0x765],ram[0x31b]];
  const changes=[];
  let previous=settings(),entries=0,waits=0,maskWrites=0;
  assert.deepEqual(previous,[0,6]);
  for(let f=12857;f<=26400;f++){
    const a=Number(f>=12862&&(f-12862)%12<6);
    gb.begin_frame(f>=13000&&f<14000?a|2:a);
    for(let i=0;;i++){
      const pc=gb.step();
      if(pc<0)break;
      assert.ok(i<100000);
      // Substitute only the dialogue ID at the initial speaker's event dispatch.
      if(f===12864&&pc===0x30d2){
        assert.equal(ram[0x442],8);
        ram[0x442]=0xe8;
      }
      if(pc===0x1487)maskWrites++;
      if(pc===0x8ef){
        assert.deepEqual(settings(),[3,6]);
        assert.equal(waits,12*entries);
        entries++;
      }
      if(pc===0x912)assert.fail('B extended a masked wait');
      if(pc===0x916)waits++;
      if(previous[0]!==ram[0x765]||previous[1]!==ram[0x31b]){
        previous=settings();
        changes.push([f,pc,...previous]);
      }
      if([0xc28,0xcc2,0x200,0x23b].includes(pc))changes.push([f,pc,...settings()]);
      if(pc===0x679b&&gb.rom_bank()===1){
        assert.deepEqual([maskWrites,entries,waits],[1,643,7716]);
        assert.deepEqual(changes,[
          [12867,0x1487,3,6],[25438,0xc28,3,6],[25732,0xcc2,3,6],
          [25745,0x200,3,6],[25745,0x76,3,0],[25746,0x76,0,0],
          [25747,0x23b,0,0],[26317,0x679b,0,6]
        ]);
        return;
      }
    }
  }
  assert.fail('Ending did not return to startup defaults');
});

test('Rev 0 dialogue 01:08: raw A boundary, repeat and party name pixels',localTrace,async t=>{
  const {gb,memory,lcd,snapshot,files}=await fixedSpeaker();
  const ram=memory.subarray(gb.work_ram()),native=nativeTalk(t);
  const page=files.get('events/4833.json')[0].page;
  for(const [start,length,slot] of [[12862,1,0],[12862,2,0],[12862,30,1],[12863,30,2],[12857,60,3]]){
    memory.set(snapshot);
    ram[0x2a0]=[0xe4,0xe1,0xc6,0x27][slot];
    if(slot)ram.set([0x80+slot,0x81,0xff,0xff],0x200+32*slot);
    const name=leaderName(ram),input=openingInput(),raw=[],observed=[],expected=[];
    let talk,seen=0;
    for(let f=12857;f<=12916;f++){
      raw.push(Number(f>=start&&f<start+length));
      const keys=sampleInput(input,raw.at(-1));
      if(talk)expected.push(advanceTalk(talk,keys));
      else{
        if(requestTalk(input,keys))talk=reserveTalk(openingField(files),files.get('events/4833.json'),[name]);
        expected.push(talk?32:0);
      }
      gb.begin_frame(raw.at(-1));
      let flags=0;
      for(;;){
        const pc=gb.step();
        if(pc<0)break;
        if(pc===0x30d6)flags|=32;
        if(pc===0x8ef)flags|=1;
        if(pc===0xcc2)flags|=2;
        if(pc===0xccb)flags|=4;
      }
      observed.push(flags);
      if(flags&32)assert.deepEqual(Array.from(ram.slice(0x785,0x789)),name);
      if(flags&1){
        seen++;
        const {x,y,width,pixels}=openingLine(files,page,name,talk.count);
        for(let j=0;j<16;j++){
          const offset=(y+j)*160+x;
          assert.deepEqual(lcd.slice(offset,offset+width),pixels.slice(j*width,(j+1)*width),'frame '+f+' row '+j);
        }
      }
    }
    assert.equal(seen,length===1?0:length===2?4:16);
    assert.deepEqual(expected,observed);
    assert.deepEqual(native(16,raw,6,0,true),observed);
  }
});

test('Rev 0 front speaker: isolate occupancy, offset sign, slot order and layers',localTrace,async t=>{
  const {gb,memory,snapshot}=await fixedSpeaker();
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const frames=[],expected=[];
  const directions=[[0,1],[0,-1],[-1,0],[1,0]];
  for(const [dir,[dx,dy]] of directions.entries()){
    for(const offset of [-16,-1,0,1,16]){
      for(const mode of ['incoming','leaving','empty','hidden','blocked','duplicate']){
        memory.set(snapshot);
        for(let f=12857;f<=12863;f++)assert.ok(gb.frame(Number(f>=12862)));
        gb.begin_frame(1);
        const x=31+dx,y=19+dy;
        let result=-1,checked=false;
        for(let i=0;;i++){
          const pc=gb.step();
          if(pc<0)break;
          assert.ok(i<100000);
          if(pc===0x3039){
            r[0x436]=dir;
            r[0x434]=2;
            r[4096+64*y+x]=mode==='empty'?0:128;
            for(let p=0x600;p<0x700;p+=16)r[p]=128;
            const sign=mode==='leaving'?0:Math.sign(offset);
            r.set([x-dx*sign,dx*offset,y-dy*sign,dy*offset],0x600);
            r[0x60b]=mode==='blocked'?1:2;
            r.copyWithin(0x610,0x600,0x610);
            r[0x619]=9;
            r[0x61b]=2;
            if(mode==='hidden')r[0x600]|=128;
            if(!['hidden','duplicate','blocked'].includes(mode))r[0x610]|=128;
            frames.push(r.slice());
            checked=true;
          }
          if(pc===0x30d6)result=r[0x442]-8;
        }
        assert.ok(checked);
        expected.push(result);
        assert.equal(frontSpeaker(frames.at(-1)).slot??-1,result,dir+' '+offset+' '+mode);
      }
    }
  }
  assert.ok(expected.includes(0)&&expected.includes(1)&&expected.includes(-1));
  assert.deepEqual(nativeSpeakers(t,frames),expected);
});

test('Rev 0: dialogue shares the field buffer and copies 20 tiles per VRAM row',localTrace,async()=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
  assert.ok(gb.boot());
  const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
  const video=new Uint8Array(gb.memory.buffer,gb.video_ram(),8192);
  const buffer=ram.subarray(4096,4256);
  const terrain=openingField(project.files).cells.slice(0,160);
  let border;
  const changes=[],copies=new Set();
  for(let f=1;f<=13495;f++){
    const key=f>=13200&&f<13204?1:f>=13255&&f<13261?8:f>=13470&&f<13475?2:openingButtons(f,12908);
    if([12804,12911,12912,13495].includes(f)){
      gb.begin_frame(key);
      let resumed=false;
      for(let i=0;;i++){
        const before=buffer[0],pc=gb.step();
        if(pc<0)break;
        assert.ok(i<100000);
        if(buffer[0]!==before)changes.push([f,pc]);
        if(pc===0x3249)resumed=true;
        if(pc!==0x82)continue;
        const index=gb.source_address()-1-0xd000;
        if(index<0||index>=160)continue;
        const addr=0x9c00+32*Math.floor(index/20)+index%20;
        assert.equal(f,12912);
        assert.equal(gb.destination(),addr);
        // Some stores are retried. Require every destination and the completed rows.
        if(video[addr-0x8000]!==buffer[index])continue;
        copies.add(index);
      }
      if(f===13495)assert.ok(resumed);
    }else assert.ok(gb.frame(key));
    if(f===12370)border=buffer.slice();
    if(f===12803||f>=12911)assert.deepEqual(buffer,border,'window '+f);
    if(f===12804||f===12910)assert.deepEqual(buffer,terrain,'terrain '+f);
    if(f===12912){
      for(let y=0;y<8;y++){
        const at=0x1c00+32*y;
        assert.deepEqual(video.slice(at,at+20),border.slice(y*20,y*20+20));
      }
    }
  }
  assert.equal(copies.size,160);
  assert.deepEqual(changes,[[12804,0x230a],[12911,0xa6b]]);
});

test('Rev 0 punctuation tiles survive naming and field entry',localTrace,async ()=>{
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const image=readFileSync(rom);
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(image,gb.image());
  assert.ok(gb.boot());
  for(let f=1;f<=talkFrame;f++){
    assert.ok(gb.frame(openingButtons(f)));
    if(f!==1636&&f!==talkFrame)continue;
    for(const id of [0xd8,0xe8]){
      const source=0x10800+(id-0x80)*16;
      const dest=gb.video_ram()+id*16;
      assert.ok(image.subarray(source,source+16).equals(memory.subarray(dest,dest+16)));
    }
  }
});

async function beforeSharedStep(){
  const gb=(await WebAssembly.instantiate(readFileSync(modulePath))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(readFileSync(rom),gb.image());
  assert.ok(gb.boot());
  for(let f=1;f<=13057;f++)gb.frame(f>=12906&&f<13025?128:openingButtons(f));
  return {gb,memory,checkpoint:memory.slice()};
}

test('Rev 0 opening: player and NPC enter the same cell and leave in either order',localTrace,async()=>{
  const {gb,memory,checkpoint}=await beforeSharedStep();
  const cell=gb.work_ram()+0x1720; // D720 = D000 + 28 * 64 + 32
  function positions(){
    const {map,x,y,moving,slots,offsets}=fieldSnapshot(gb);
    assert.equal(map,'4833');
    return [x,y,moving,slots[0].x,slots[0].y,offsets[0].dx,offsets[0].dy,memory[cell]];
  }
  assert.deepEqual(positions(),[31,28,0,33,28,0,0,0x12]);
  const checks=new Set([0x2718,0x3291,0x354b,0x355d,0x391d,0x3b2e]);
  for(const [right,back,playerX,npcX] of [
    [13058,false,32,33],[13060,false,31,32],
    [13059,true,32,32],[13059,false,32,32]
  ]){
    memory.set(checkpoint);
    const order=[],changes=[];
    const simultaneous=right===13059;
    const end=!simultaneous?13077:back?13103:14929;
    for(let f=13058;f<=end;f++){
      gb.begin_frame(openingButtons(f,right,16)||(back&&f>=13085&&f<13091?32:0));
      for(let n=0;;n++){
        assert.ok(n<100000);
        const before=memory[cell],pc=gb.step();
        if(pc<0)break;
        if(f===13061&&checks.has(pc))order.push(pc);
        if(before!==memory[cell])changes.push([f,pc,memory[cell]]);
      }
      if(f===13061&&simultaneous)assert.deepEqual(positions(),[32,28,4,33,28,-1,0,0x92]);
      if(f===13077)assert.deepEqual(positions(),[playerX,28,0,npcX,28,0,0,0x92]);
      if(f===13153)assert.deepEqual(positions(),[32,28,0,32,29,0,0,0x12]);
      if(f>=13137)assert.equal(memory[gb.work_ram()+0x43d],0);
      if(f===14907)assert.deepEqual(positions(),[32,28,0,32,29,0,-1,0x92]);
      if(f===14923)assert.deepEqual(positions(),[32,28,0,32,28,0,0,0x92]);
    }
    if(!simultaneous)continue;
    assert.deepEqual(order,[...checks]);
    assert.deepEqual(changes,back
      ?[[13061,0x355d,0x92],[13087,0x3b3f,0x12],[13088,0x3537,0x92]]
      :[[13061,0x355d,0x92],[13137,0x354b,0x12],[14907,0x355d,0x92],[14929,0x354b,0x12]]);
    if(back)assert.deepEqual(positions(),[31,28,0,32,28,0,0,0x92]);
    else assert.deepEqual(positions(),[32,28,0,32,28,1,0,0x12]);
  }
});

function objectShade(vram,regs,oam,p,x,y){
  const attr=oam[p+3],row=oam[p+2]*16+2*(attr&64?7-y:y);
  const bit=attr&32?x:7-x;
  const color=(vram[row]>>bit&1)+2*(vram[row+1]>>bit&1);
  return color?(regs[attr&16?9:8]>>(2*color)&3):null;
}

test('Rev 0 overlapping sprites: visible pixels and front speaker after arrival',localTrace,async t=>{
  const {gb,memory,checkpoint}=await beforeSharedStep();
  const lcd=lcdComparison(t),frames=[],expected=[];
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const vram=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+160);
  for(const right of [13058,13059,13060]){
    memory.set(checkpoint);
    const overlap=right===13059;
    let ptr;
    for(let f=13058;f<=13084;f++)ptr=gb.frame(openingButtons(f,right,16));
    const shades=memory.subarray(ptr,ptr+160*144);
    lcd.check({vram,oam,scx:regs[3],scy:regs[2],wy:regs[0]&32?regs[10]:144,
      signedTiles:true,bgp:regs[7],obp0:regs[8],obp1:regs[9]},shades,right);
    for(let p=0;p<16;p+=4){
      assert.equal(oam[p+16],oam[p]);
      assert.equal(oam[p+17],oam[p+1]+(overlap?0:16));
    }
    if(overlap){
      // Count only pixels which distinguish the two sprites after palette mapping.
      let distinct=0,through=0;
      for(let p=0;p<16;p+=4)for(let y=0;y<8;y++)for(let x=0;x<8;x++){
        const leader=objectShade(vram,regs,oam,p,x,y),npc=objectShade(vram,regs,oam,p+16,x,y);
        if(npc===null||leader===npc)continue;
        assert.equal(shades[(oam[p]-16+y)*160+oam[p+1]-8+x],leader??npc);
        if(leader===null)through++;
        else distinct++;
      }
      assert.deepEqual({distinct,through},{distinct:61,through:33});
    }
    const events=[];
    for(let f=13085;f<=13100;f++){
      gb.begin_frame(openingButtons(f,13086));
      for(let n=0;;n++){
        assert.ok(n<100000);
        const pc=gb.step();
        if(pc<0)break;
        if(f===13088&&pc===0x3039){
          frames.push(r.slice());
          assert.equal(gb.input_flags(),1);
          const speaker=frontSpeaker(r);
          assert.deepEqual([speaker.x,speaker.y],[right===13060?32:33,28]);
          assert.equal(speaker.reason,overlap?'empty':'found');
          assert.equal(speaker.slot??-1,overlap?-1:0);
          expected.push(overlap?-1:0);
        }
        if(pc===0x30d6)events.push([f,r[0x443],r[0x442]]);
      }
    }
    assert.deepEqual(events,overlap?[]:[[13088,1,8]]);
  }
  assert.equal(frames.length,3);
  assert.deepEqual(nativeSpeakers(t,frames),expected);
  lcd.finish(3);
});

test('Rev 0 partial overlap: individual sprite X precedes OAM order on both exits',localTrace,async t=>{
  const {gb,memory,checkpoint}=await beforeSharedStep();
  const lcd=lcdComparison(t);
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const vram=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+160);
  const counts=[],approach=[0,0,0];
  for(const key of [32,16]){
    memory.set(checkpoint);
    const wins=[0,0,0]; // leader further left, same X, NPC further left
    for(let f=13058;f<=13104;f++){
      const ptr=gb.frame(openingButtons(f,13059,16)||openingButtons(f,13085,key));
      if(f<13070||(key===16&&f<13089))continue;
      const shades=memory.subarray(ptr,ptr+160*144);
      lcd.check({vram,oam,scx:regs[3],scy:regs[2],wy:regs[0]&32?regs[10]:144,
        signedTiles:true,bgp:regs[7],obp0:regs[8],obp1:regs[9]},shades,f);
      const distance=f<=13078?2*(13078-f):Math.max(0,f-13088)*(key===32?1:-1);
      assert.equal(oam[17]-oam[1],distance);
      for(let p=0;p<16;p+=4)for(let q=16;q<32;q+=4){
        if(oam[p]!==oam[q])continue;
        const a=oam[p+1]-8,b=oam[q+1]-8;
        for(let x=Math.max(a,b);x<Math.min(a,b)+8;x++)for(let y=0;y<8;y++){
          const leader=objectShade(vram,regs,oam,p,x-a,y);
          const npc=objectShade(vram,regs,oam,q,x-b,y);
          if(leader===null||npc===null||leader===npc)continue;
          assert.equal(shades[(oam[p]-16+y)*160+x],a<=b?leader:npc);
          const group=1+Math.sign(a-b);
          if(f<13078)approach[group]++;
          if(f>=13089)wins[group]++;
        }
      }
    }
    counts.push(wins);
  }
  assert.deepEqual(approach,[75,17,54]);
  assert.deepEqual(counts,[[216,15,140],[133,5,209]]);
  lcd.finish(51);
});
