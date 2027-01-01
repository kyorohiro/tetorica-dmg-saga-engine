import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {importProject} from '../docs/reference/project.mjs';
import {openingButtons,endFrame,talkFrame,fieldSnapshot} from '../docs/reference/opening.mjs';

const path='w/roms/SaGa2.gb';
test('Rev 0 opening: first step and NPC occupancy from assembled Files',{skip:!existsSync(path)},async()=>{
  const project=await importProject(new Blob([readFileSync(path)]));
  const gb=(await WebAssembly.instantiate(readFileSync('docs/reference/player.wasm'))).instance.exports;
  gb._initialize();
  const rows=project.files.get('npc/4833.json');
  assert.equal(rows[0].x,33);
  assert.equal(rows[0].pc,0x484c);
  for(const [down,x] of [[false,33],[true,33],[true,34]]){
    rows[0].x=x;
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const occupied=(x,y)=>Boolean(ram[4096+y*64+x]&128);
    const maps=[];
    let prev=0;
    for(let frame=1;frame<=endFrame;frame++){
      assert.ok(gb.frame(!down&&frame>12840?0:openingButtons(frame)));
      const map=ram[0x2a5]+256*ram[0x2a6];
      if(map!==prev)maps.push([frame,map]);
      prev=map;
      if(frame===12825)assert.equal(ram[0x600],21);
      if(frame===12826||frame===endFrame){
        const slots=fieldSnapshot(gb).slots;
        assert.deepEqual(slots,rows.slice(0,4).map(({x,y,type,event},slot)=>({slot,x,y,type,event})));
      }
      if(frame>=12840){
        const state=fieldSnapshot(gb);
        const moved=down&&frame>=12863;
        assert.deepEqual([state.x,state.y,state.moving],[31,moved?20:19,moved&&frame<12879?1:0]);
        if(frame===12840)assert.deepEqual([occupied(33,27),occupied(34,27)],[x===33,x===34]);
      }
    }
    assert.deepEqual(maps,[[1745,0x4800],[1912,0x486b],[6956,0x489d],[12781,0x4833]]);
    assert.deepEqual([occupied(31,19),occupied(31,20)],[!down,down]);
  }
});

test('Rev 0 opening: NPC pixels, blocked step and A-button event selection',{skip:!existsSync(path)},async()=>{
  const project=await importProject(new Blob([readFileSync(path)]));
  const gb=(await WebAssembly.instantiate(readFileSync('docs/reference/player.wasm'))).instance.exports;
  gb._initialize();
  const npc=project.files.get('npc/4833.json')[0];
  function replay(x,y,talk){
    Object.assign(npc,{x,y});
    new Uint8Array(gb.memory.buffer,gb.image(),project.rom.length).set(project.assemble());
    assert.ok(gb.boot());
    let lcd,first;
    for(let frame=1;frame<=talkFrame;frame++){
      const ptr=gb.frame(openingButtons(frame,talk?12869:0));
      assert.ok(ptr);
      if(frame===12862)lcd=new Uint8Array(gb.memory.buffer,ptr,160*144).slice();
      if(frame<12869)continue;
      const state=fieldSnapshot(gb);
      if(state.type===1&&state.event===8)first??=frame;
      if(frame===endFrame)assert.deepEqual([state.x,state.y,state.moving],[31,x===31?19:20,0]);
      if(frame===talkFrame){
        const selected=x===31&&talk;
        assert.equal(first,selected?12871:undefined);
        assert.deepEqual([state.type,state.event],selected?[1,8]:[255,255]);
      }
    }
    return lcd;
  }
  const baseline=replay(33,27,true);
  const changes=lcd=>Array.from(lcd.keys()).filter(i=>lcd[i]!==baseline[i]);
  const front=changes(replay(31,20,true));
  assert.equal(front.length,153);
  assert.ok(front.every(i=>i%160>=73&&i%160<=87&&i>=80*160&&i<96*160));
  assert.deepEqual(changes(replay(32,20,true)),front.map(i=>i+16));
  assert.deepEqual(changes(replay(31,20,false)),front);
});

test('Rev 0 opening: moving NPC occupancy, LCD and input boundaries',{skip:!existsSync(path)},async()=>{
  const project=await importProject(new Blob([readFileSync(path)]));
  const gb=(await WebAssembly.instantiate(readFileSync('docs/reference/player.wasm'))).instance.exports;
  gb._initialize();
  Object.assign(project.files.get('npc/4833.json')[0],{x:31,y:20});
  const rom=project.assemble();
  function replay(start,down=false){
    new Uint8Array(gb.memory.buffer,gb.image(),rom.length).set(rom);
    assert.ok(gb.boot());
    const ram=new Uint8Array(gb.memory.buffer,gb.work_ram(),8192);
    const occupied=y=>ram[4096+y*64+31]>>7;
    let talk,step,pixels;
    for(let f=1;f<=talkFrame;f++){
      const input=down&&f>=start&&f<start+6?128:openingButtons(f,down?0:start);
      const ptr=gb.frame(input);
      assert.ok(ptr);
      if(f<12869)continue;
      const state=fieldSnapshot(gb);
      if(state.type===1&&state.event===8)talk??=f;
      if(state.y===20)step??=f;
      if(start||f>12897)continue;
      const moving=f>=12881;
      assert.deepEqual([occupied(20),occupied(21)],moving?[0,1]:[1,0]);
      assert.deepEqual([ram[0x602],ram[0x603]],f===12897?[21,0]:[20,Math.max(0,f-12880)]);
      if(f>=12880&&f<=12883){
        const lcd=new Uint8Array(gb.memory.buffer,ptr,160*144);
        const rect=Array.from({length:16},(_,i)=>lcd.slice((80+i)*160+72,(80+i)*160+88));
        if(f===12880)pixels=rect;
        else if(f<12883)assert.deepEqual(rect,pixels);
        else assert.notDeepEqual(rect,pixels);
      }
    }
    return [talk,step];
  }
  assert.deepEqual(replay(0),[undefined,undefined]);
  for(let start=12876;start<=12883;start++){
    assert.deepEqual(replay(start),[start<=12879?start+2:undefined,undefined],'A '+start);
    assert.deepEqual(replay(start,true),[undefined,Math.max(12882,start+2)],'Down '+start);
  }
});
