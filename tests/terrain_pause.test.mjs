import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {partyDetailRows,menuActors,advanceMenuPose,menuPortraitOam,loadPartyPortraits,openingPartyPanel,openingMenuList,lowerMenuTiles,openingMenuPanels,drawMenuPanel,openingMenuWindow,transferMenuTerrain,openingTerrainClock,terrainFrame,loadTerrainTiles,animateTerrainRow} from '../docs/reference/field.mjs';
import {openingEquipmentChange,equipmentExchange,equipmentDecision,equipmentCursor,advanceEquipmentCursor,partyMenuCursor,startMenuCursor,advanceMenuCursor,advanceTalk,RETURN,openingInput,sampleInput,requestTalk} from '../docs/reference/talk.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {fifthMember} from '../docs/viewer/party.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeMenuTerrain,nativeTerrainTiles} from './talk-helper.mjs';

test('equipment scrolls only at the edges of its six visible slots',()=>{
  const files=new Map([['banks/0F.bin',new Uint8Array(0x238)]]);
  for(const [forward,back] of [[128,64],[16,32]]){
    const cursor=equipmentCursor(files);
    const changes=[];
    let previous=-1;
    for(let f=0;f<160;f++){
      const {index,first}=advanceEquipmentCursor(cursor,f<80?forward:back);
      if(previous!==index)changes.push([f,index,first]);
      previous=index;
    }
    assert.deepEqual(changes,[
      [0,0,0],[4,1,0],[34,2,0],[39,3,0],[44,4,0],[49,5,0],[54,6,1],[62,7,2],
      [84,6,2],[114,5,2],[119,4,2],[124,3,2],[129,2,2],[134,1,1],[142,0,0]
    ]);
  }
});

test('cancel preserves the swap destination or the original equipment slot',()=>{
  const files=new Map([['banks/0F.bin',new Uint8Array(0x238)]]);
  for(const parent of [0,2]){
    const s=equipmentCursor(files);
    for(let f=0;f<60;f++)advanceEquipmentCursor(s,128);
    assert.equal(equipmentDecision(s,parent,'A').target,parent===0?'swap':'inventory');
    if(parent===0)for(let f=0;f<12;f++)advanceEquipmentCursor(s,128);
    assert.deepEqual(equipmentDecision(s,parent,'B'),
      {target:'equipment',index:parent===0?7:6,first:parent===0?2:1});
    assert.equal(equipmentDecision(s,parent,'B').target,'party');
  }
});

test('the trash choice cannot address the relic count after inventory',()=>{
  const ram=new Uint8Array(0x2db);
  ram.set([1,50],0x20f);
  const s={mode:'inventory',sourceSlot:0};
  assert.deepEqual(equipmentExchange(s,ram,0x200,16).writes,[{at:0x20f,bytes:[255,255]}]);
  assert.throws(()=>equipmentExchange(s,ram,0x200,17),RangeError);
  assert.deepEqual([...ram.slice(0x20f,0x211)],[1,50]);
});

test('Start cursor wraps, filters taps and repeats after 30 then every 5 frames',()=>{
  const bank=new Uint8Array(0x238);
  bank.set([16,8,16,16,24,8,24,16],0x230);
  const cursor=startMenuCursor(new Map([['banks/0F.bin',bank]]),[2,0,4,1,6,2]);
  const frames=Array.from({length:40},(_,i)=>advanceMenuCursor(cursor,i===0?16:i>=3?32:0));
  assert.deepEqual([...frames[7]],[64,24,120,0,64,32,121,0,72,24,122,0,72,32,123,0]);
  assert.deepEqual(frames.map(f=>f[0]),[...Array(7).fill(32),...Array(30).fill(64),48,48,48]);
  for(let i=0;i<3;i++)assert.equal(advanceMenuCursor(cursor,32)[0],i===2?32:48);
});

test('Start resolves direction before cancel before confirm and locks the result',()=>{
  const files=new Map([['banks/0F.bin',new Uint8Array(0x238)]]);
  for(const [key,expected] of [[1,{index:1,pc:0x5573}],[3,{index:255,pc:0x5eb1}]]){
    const cursor=startMenuCursor(files,[2,0,4,0]);
    for(const raw of [129,129,0,0,0,key,key,0])advanceMenuCursor(cursor,raw);
    assert.equal(cursor.index,1);
    assert.equal(cursor.decision,undefined);
    advanceMenuCursor(cursor,0);
    assert.deepEqual(cursor.decision,expected);
    for(let i=0;i<8;i++)advanceMenuCursor(cursor,128);
    assert.equal(cursor.index,1);
  }
});

test('Terrain resumes on dialogue return and one pass after menu return',()=>{
  const clock=openingTerrainClock();
  const step=action=>terrainFrame(clock,action);
  assert.ok(step());
  for(let i=0;i<5;i++)assert.equal(step(),false);
  assert.ok(step({talk:true}));
  assert.equal(step(),false);
  assert.equal(step({returned:true}),true);
  for(let images=0;images<=6;images++){
    assert.ok(step({menu:true}));
    assert.equal(step(),false);
    assert.equal(step({cancel:true,images}),false);
    for(let i=0;i<13+images*2;i++)assert.equal(step({cancel:true,images}),false);
  }
  assert.ok(step());
});

test('Menu terrain uses only the spare map strips and round trips in JS and C',t=>{
  const initial=Uint8Array.from({length:8192},(_,i)=>(i*47)^(i>>5));
  const v=initial.slice(),expected=initial.slice();
  expected.set(initial.subarray(0x1600,0x17c0),0x1e40);
  for(let i=0;i<64;i++)expected[0x1c14+32*(i>>3)+(i&7)]=initial[0x17c0+i];
  transferMenuTerrain(v);
  assert.deepEqual(v,expected);
  const saved=v.slice();
  v.fill(0,0x1600,0x1800);
  const overwritten=v.slice();
  transferMenuTerrain(v,true);
  assert.deepEqual(v,expected);
  assert.deepEqual(nativeMenuTerrain(t,[Buffer.of(0),initial,Buffer.of(1),overwritten]),Buffer.concat([saved,v]));
});

test('The menu clears only visible Window cells and hides without erasing either map',()=>{
  const v=new Uint8Array(8192).fill(42),lcd=new Uint8Array(12);
  lcd[0]=0xc3;
  lcd[10]=145;
  lcd[11]=7;
  openingMenuWindow(v,lcd,12);
  for(let i=0;i<v.length;i++)
    assert.equal(v[i],i>=0x1c00&&i<0x1e40&&i%32<20?0x75:42);
  assert.equal(lcd[0],0xc3);
  openingMenuWindow(v,lcd,14);
  assert.deepEqual([lcd[0],lcd[10],lcd[11]],[0xe3,0,7]);
  const before=v.slice();
  openingMenuWindow(v,lcd,200,13);
  assert.deepEqual([lcd[0],lcd[10],lcd[11]],[0xc3,0,7]);
  assert.deepEqual(v,before);
});

test('Window layout comes from Files, clips coordinate flags and preserves row gaps',()=>{
  const bank=new Uint8Array(16384),files=new Map([['banks/0B.bin',bank]]);
  const v=new Uint8Array(8192),ram=new Uint8Array(8192);
  bank.set([0x91,0x30,3,2],0x355d);
  ram.set([1,2,3,4,5,6],0x800);
  drawMenuPanel(v,ram.subarray(0x800),openingMenuPanels(files,4)[0]);
  const first=0x1c00+16*32+17;
  assert.deepEqual([...v.slice(first,first+3)],[1,2,3]);
  assert.deepEqual([...v.slice(first+32,first+35)],[4,5,6]);
  assert.equal(v.filter(Boolean).length,6);
  bank[0x355f]=4;
  assert.throws(()=>openingMenuPanels(files,4),RangeError);
});

test('Lower Start panels use live counters, literal tiles and fixed decimal widths',()=>{
  const bank=new Uint8Array(16384),files=new Map([['banks/0B.bin',bank]]);
  const ram=new Uint8Array(8192);
  bank.set([3,0x1e,0,0],0x32d9);
  bank.set([3,0x81,0x82,0x83,0x2c,0x84,0],0x32e1);
  const left=()=>lowerMenuTiles(files,ram,{address:0x72d5,width:10,height:3});
  const right=()=>lowerMenuTiles(files,ram,{address:0x72dd,width:8,height:3});
  assert.deepEqual([...left().slice(11,19)],[255,255,255,255,255,0x80,0xc4,0xe6]);
  ram.set([0x40,0x42,0x0f],0x2a2);
  assert.deepEqual([...left().slice(11,17)],Array(6).fill(0x89));
  ram[0x2d9]=7;
  assert.deepEqual([...right().slice(9,15)],[0x81,0x82,0x83,255,0x87,0x84]);
  ram[0x2d9]=100;
  assert.deepEqual([...right().slice(12,14)],[0x89,0x89]);
  ram.fill(255,0x2a2,0x2a5);
  assert.throws(left,/sentinel/);
  bank[0x32e5]=0;
  assert.throws(right,/counter/);
});

test('Start list separates selection markers, spaces and voiced kana',()=>{
  const bank=new Uint8Array(16384),table=new Uint8Array(16384);
  const files=new Map([['banks/0B.bin',bank],['banks/0F.bin',table]]);
  const read=()=>openingMenuList(files,{address:0x72ab,width:8,height:15});
  table[0x3aa0]=0x90;
  table[0x3aa0+0x76-0x4e]=0x91;
  bank.set([0x2e,0xff,0x4e,6,0xff,0x2e,0x76,0],0x32af);
  const {tiles,positions}=read();
  assert.deepEqual(positions,[2,0,4,1]);
  assert.deepEqual([tiles[10],tiles[18],tiles[26],tiles[34]],[0xf0,0x90,0xf1,0x91]);
  bank[0x32af]=1;
  assert.throws(read,/command/);
  bank.fill(0xff,0x32af,0x32d5);
  assert.throws(read,/overflow/);
  bank.fill(0x2e,0x32af,0x32d5);
  assert.throws(read,/unterminated/);
});

test('Party details keep stat order, item marks, unlimited uses and empty slots distinct',()=>{
  const table=new Uint8Array(16384).fill(0xff),ram=new Uint8Array(0x300);
  table[0x2640]=0x4e;
  table[0x3aa0]=0x91;
  ram.set([0x4e,0x76,0x8a,0xff],0x200);
  table[0x3aa0+0x76-0x4e]=0x92;
  ram.set([1,0,0,4,1,2,3,4,0,254,255,1],0x207);
  const rows=partyDetailRows(new Map([['banks/0F.bin',table]]),ram,0x200,0);
  assert.deepEqual([...rows[0].tiles],[255,255,129,116,137,137,137]);
  assert.deepEqual(rows.slice(1,5).map(r=>r.tiles[1]),[129,132,130,131]);
  assert.equal(rows[5].tiles[0],0xf0);
  assert.equal(rows[6].tiles[0],0x91);
  assert.equal(rows[6].tiles[10],0xf2);
  assert.ok(rows[8].tiles.every(t=>t===255));
  assert.deepEqual(rows.slice(-4,-2).map(({x,y,tiles})=>[x,y,...tiles]),[
    [3,1,0xf0,0xf1,0xff,0xff],[3,2,0x91,0x92,0x8a,0xff],
  ]);
});

test('Party panel resolves each field through the formation independently',()=>{
  const bank=new Uint8Array(16384),ram=new Uint8Array(0x2a1);
  const files=new Map([['banks/0B.bin',bank],['banks/0F.bin',new Uint8Array(16384)]]);
  const panel={address:0x72e8,x:7,y:1,width:13,height:10};
  const read=()=>openingPartyPanel(files,ram,panel);
  ram[0x2a0]=0x1b;
  for(let i=0;i<4;i++){
    const at=0x200+i*32;
    ram.fill(0x81+i,at,at+4);
    ram[at+7]=i+1;
    ram[at+9]=20+i;
    bank.set([2,0x2e,1,8,i,3,255,255,255,255,0x24,1,5,255,255,
      0x1f,i,0x2f,0x3b,2,i===3?0:6],0x32ec+i*21);
  }
  bank.set([7,1,13,10],0x32e8);
  for(const at of [0x32ab,0x32d5,0x32dd])bank.set([0,0,3,3],at);
  const picker=partyMenuCursor(files,ram,2);
  for(const raw of [64,64,0,0,1,1,0,0])advanceMenuCursor(picker,raw);
  assert.deepEqual(picker.decision,{index:3,member:0x200,pc:0x5e0d});
  assert.throws(()=>partyMenuCursor(files,ram,1),/unsupported/);
  const {tiles,positions}=read();
  assert.deepEqual(positions,[3,6,5,6,7,6,9,6]);
  assert.deepEqual([...tiles.slice(20,23)],[255,255,0x83]);
  assert.deepEqual([...tiles.slice(29,38)],[0x84,0x84,0x84,0x84,0x74,255,255,0x82,0x81]);
  assert.equal(tiles[8*13+3],0x81);
  bank[0x32fc]=5;
  assert.throws(read,/slot/);
  bank[0x32ec]=0;
  assert.throws(read,/command/);
});

test('Companion state selects an extra panel and only replaces its own eight tiles',()=>{
  const bank=new Uint8Array(16384),ram=new Uint8Array(8192);
  const images=bank.slice(),graphics=bank.slice();
  const files=new Map([['banks/0B.bin',bank],['banks/0D.bin',images],['banks/03.bin',graphics],['banks/0F.bin',bank.slice()]]);
  for(const at of [0x32ab,0x32d5,0x32dd,0x32e8])bank.set([0,0,3,3],at);
  bank.set([7,10,13,4,2,0x2e,1,8,4,3,255,255,255,255,0x24,4,
    5,255,255,0x1f,4,0x2f,0x3b,4,0],0x3340);
  ram.fill(0x81,0x280,0x284);
  ram[0x284]=7;
  images[0x2b77]=3;
  graphics.fill(123,768,1024);
  ram[0x2f6]=15;
  assert.equal(openingMenuPanels(files,8,ram).length,4);
  ram[0x2f6]=16;
  const panel=openingPartyPanel(files,ram,openingMenuPanels(files,8,ram)[3]);
  assert.deepEqual(panel.positions,[12,6]);
  assert.deepEqual(panel.portraits,[7]);
  const v=new Uint8Array(8192);
  loadPartyPortraits(files,v,panel);
  assert.deepEqual(v,new Uint8Array(8192).fill(123,512,640));
  images[0x2b77]=64;
  assert.throws(()=>loadPartyPortraits(files,v,panel),/image index/);
});

test('Menu portrait phase follows the menu clock and respects stationary poses',()=>{
  const table=new Uint8Array(16384),poses=table.slice(),images=table.slice();
  const files=new Map([['banks/0F.bin',table],['banks/01.bin',poses],['banks/0D.bin',images]]);
  table.set([3,2,1,0,4,5,6,7],0x238);
  table[0x240]=0xc0;
  table[0x244]=0x88;
  images[0x2b77]=3;
  poses[0x303]=1;
  const records=menuActors(files,{portraits:[0,7],statuses:[0,12],
    positions:[3,6,5,6],portraitOffset:0});
  assert.deepEqual([...records],[0xc0,0,16,64,0x89,5,32,64]);
  table.set([11,9],0x230);
  table[0x200]=3;
  table[0x218]=0x22;
  table[0x204]=1;
  const clock={count:0,phase:0};
  for(let i=1;i<=32;i++){
    const phase=advanceMenuPose(clock);
    assert.equal(phase,(i>>4)&1);
    const oam=menuPortraitOam(files,records,phase);
    assert.deepEqual([...oam.slice(0,4)],phase?[27,74,2,32]:[27,73,3,0]);
    assert.deepEqual([...oam.slice(16,20)],[43,73,9,16]);
  }
});

// Only count Window cells on screen. Other cells contain tile backup data.
function menuCells(v){
  const cells=[];
  for(let y=0;y<18;y++)for(let x=0;x<20;x++){
    const id=v[0x1c00+32*y+x];
    if(id>=0x70&&id<=0x7f)cells.push([x,y,id]);
  }
  return cells;
}

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: predict terrain freeze and restart across dialogue, Start and Select',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project,map=files.get('maps/4833.json');
  Object.assign(files.get('npc/4833.json')[0],{x:32,y:20});
  const page=files.get('events/4833.json').find(e=>e.page).page;
  const gb=(await WebAssembly.instantiate(readFileSync(wasm))).instance.exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const ram=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const lcd=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  for(let f=1;f<=12856;f++)assert.ok(gb.frame(openingButtons(f)));
  const seed=memory.slice(),requests=[],expected=[];
  const transfers=[],results=[];
  // Move just the first Start panel by one tile in a temporary Files copy.
  const bank=files.get('banks/0B.bin').slice();
  bank[0x32d5]++;
  const edited=openingMenuPanels(new Map([['banks/0B.bin',bank]]),8)[0];
  memory.set(bank,gb.image()+11*0x4000);
  for(let f=12857;f<=12908+edited.draw;f++)assert.ok(gb.frame(openingButtons(f,12908,8)));
  for(let row=0;row<edited.height;row++){
    const left=0x1c00+32*(edited.y+row);
    assert.equal(video[left],0x75);
    assert.equal(video[left+1],row===0?0xf7:row===1?0xfa:0xfc);
  }
  // Vary both live counters and a literal in the right panel. Observe the
  // actual copy frame rather than assuming constant decimal conversion cost.
  const source=new Map(files),labels=files.get('banks/0B.bin').slice();
  source.set('banks/0B.bin',labels);
  labels[0x32e2]=0x81;
  const lower=openingMenuPanels(source,8).slice(0,2);
  for(const [amount,count] of [[0,0],[1,9],[99,10],[256,77],[65536,99],[123456,100],[999999,255],[1000000,1],[0xfffffe,42]]){
    memory.set(seed);
    memory.set(labels,gb.image()+11*0x4000);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram.set([amount,amount>>8,amount>>16],0x2a2);
    ram[0x2d9]=count;
    const expected=lower.map(p=>lowerMenuTiles(source,ram,p)),frames=[];
    for(let age=0;age<=21;age++){
      gb.begin_frame(openingButtons(12908+age,12908,8));
      let pc;
      while((pc=gb.step())>=0){
        if(pc!==0xb0f||gb.source_address()!==0xc800)continue;
        const tiles=expected[frames.length];
        assert.deepEqual(ram.slice(0x800,0x800+tiles.length),tiles,'amount '+amount+' count '+count);
        frames.push(age);
      }
    }
    assert.equal(frames.length,2);
    if(amount===0)assert.deepEqual(frames,[16,19]);
    if(amount===123456)assert.deepEqual(frames,[17,20]);
  }
  function checkList({tiles,positions}){
    assert.deepEqual(ram.slice(0x800,0x800+tiles.length),tiles);
    assert.equal(ram[0x7ca],positions.length/2);
    assert.deepEqual([...ram.slice(0x380,0x380+positions.length)],positions);
  }
  for(const [at,bytes] of [[0x32b0,[0x81]],[0x32c2,[0x76]],
    [0x32af,[0x2e,0x81,6,0xff,0x2e,0x82,0]]]){
    labels.set(files.get('banks/0B.bin'));
    labels.set(bytes,at);
    memory.set(seed);
    memory.set(labels,gb.image()+11*0x4000);
    const list=openingMenuList(source,openingMenuPanels(source,8)[3]);
    let checked=false;
    for(let f=12857;f<=12946;f++){
      gb.begin_frame(openingButtons(f,12908,8));
      let pc;
      while((pc=gb.step())>=0){
        if(pc!==0xb0f||gb.source_address()!==0xc800||gb.destination()!==0x9c00)continue;
        checkList(list);
        checked=true;
      }
    }
    assert.ok(checked);
    for(let y=0;y<15;y++){
      const start=0x1c00+y*32;
      assert.deepEqual(video.slice(start,start+8),list.tiles.slice(y*8,y*8+8));
    }
  }
  // Distinguish the three independent slot operands from the display row.
  for(const [order,edit] of [[0xe4,null],[0x1b,null],[0,null],[0xe4,0x32f7],
    [0xe4,0x32fc],[0xe4,0x32ff],[0xe4,0x32fd],[0xe4,0x32f3]]){
    labels.set(files.get('banks/0B.bin'));
    if(edit)labels[edit]=edit===0x32fd||edit===0x32f3?0x81:1;
    memory.set(seed);
    memory.set(labels,gb.image()+11*0x4000);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram[0x2a0]=order;
    for(let i=0;i<4;i++){
      const at=0x200+i*32,current=[0,9,1234,65535][i],max=[0,101,998,4321][i];
      ram[at]=[0x81,0x5e,0xff,0x83][i];
      ram.set([current,current>>8,max,max>>8],at+7);
    }
    const party=openingPartyPanel(source,ram,openingMenuPanels(source,8)[2]);
    let checked=false;
    for(let age=0;age<=34;age++){
      gb.begin_frame(openingButtons(12908+age,12908,8));
      let pc;
      while((pc=gb.step())>=0){
        if(pc!==0xb0f||gb.source_address()!==0xc800||gb.destination()!==0x9c27)continue;
        checkList(party);
        checked=true;
      }
    }
    assert.ok(checked);
  }
  // Keep a populated fifth record even in the no-companion cases.
  for(const state of [0,15,...Array.from({length:15},(_,i)=>(i+1)*16),0xff]){
    memory.set(seed);
    labels.set(files.get('banks/0B.bin'));
    if(state===0xff)labels[0x32f0]=1; // only redirect the first portrait
    memory.set(labels,gb.image()+11*0x4000);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram.copyWithin(0x280,0x200,0x220);
    ram[0x280]=0x85;
    ram[0x287]=17;
    ram[0x289]=72;
    ram[0x2f6]=state;
    ram[0x2a0]=state===0x20?0x1b:0xe4;
    for(const [i,id] of [0xf0,0xf1,0xf2,0xf3,0xea].entries())ram[0x204+i*32]=id;
    const panels=openingMenuPanels(source,8,ram);
    const predicted=video.slice(),positions=[],reads=[],draws=[];
    for(let row=0;row<18;row++)predicted.fill(0x75,0x1c00+32*row,0x1c14+32*row);
    for(const p of panels){
      const party=openingPartyPanel(source,ram,p);
      if(party)loadPartyPortraits(source,predicted,party);
      const tiles=party?.tiles??openingMenuList(source,p)?.tiles??lowerMenuTiles(source,ram,p);
      drawMenuPanel(predicted,tiles,p);
    }
    for(let age=0;age<=43;age++){
      gb.begin_frame(openingButtons(12908+age,12908,8));
      let pc;
      while((pc=gb.step())>=0){
        if(pc===0x943)reads.push([gb.destination(),age]);
        if(pc!==0xb0f||gb.source_address()!==0xc800)continue;
        const p=panels[draws.length];
        draws.push([gb.destination(),age]);
        const party=openingPartyPanel(source,ram,p);
        if(party){
          positions.push(...party.positions);
          checkList({tiles:party.tiles,positions});
        }
      }
    }
    assert.deepEqual(reads,panels.map(p=>[p.address,p.read]));
    assert.deepEqual(draws,panels.map(p=>[0x9c00+p.y*32+p.x,p.draw]));
    assert.deepEqual(video.slice(0,0x280),predicted.slice(0,0x280),'images '+state);
    for(let row=1;row<=13;row++){
      const at=0x1c07+32*row;
      assert.deepEqual(video.slice(at,at+13),predicted.slice(at,at+13),'party row '+row);
    }
  }
  const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+160);
  for(const [state,flags] of [[0,0],[0xa0,0],[0xa0,1],[0,2],[0xa0,4],[0,8],
    [0xa0,16],[0,32],[0xa0,64],[0,128],[0xa0,255],[0,0x13]]){
    memory.set(seed);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram.copyWithin(0x280,0x200,0x220);
    ram[0x2f6]=state;
    for(const [i,id] of [0xf0,0xf4,0xf5,0xe1,0xea].entries())ram[0x204+i*32]=id;
    ram[0x206]=flags;
    const records=new Uint8Array(state?20:16);
    for(const panel of openingMenuPanels(files,8,ram)){
      const party=openingPartyPanel(files,ram,panel);
      if(party)records.set(menuActors(files,party),party.portraitOffset/32);
    }
    let clock,checks=0,first,back;
    const phases=new Set();
    for(let age=0;age<=150;age++){
      gb.begin_frame(age<6?8:age>=140&&age<145?2:0);
      let pc;
      while((pc=gb.step())>=0){
        if(pc===0x1785){
          clock??={count:ram[0x7c6],phase:ram[0x7c7]};
          advanceMenuPose(clock);
        }
        if(pc!==0xff80||age<11)continue;
        if(gb.dma_page()!==0xcc){back??=age;continue;}
        if(age<32){assert.equal(oam[0],0);continue;}
        first??=age;
        const size=state&&age<37?16:records.length;
        assert.deepEqual(ram.slice(0x7a6,0x7a6+size),records.slice(0,size));
        assert.deepEqual([ram[0x7c6],ram[0x7c7]],[clock.count,clock.phase]);
        const expected=menuPortraitOam(files,records.subarray(0,size),clock.phase);
        assert.deepEqual(oam.slice(0,expected.length),expected,'age '+age+' flags '+flags);
        if(size===16)assert.equal(oam[64],0);
        phases.add(clock.phase);
        checks++;
      }
    }
    assert.deepEqual([first,back,phases.size],[32,147,2]);
    assert.ok(checks>90);
  }
  const directions=Array.from({length:15},(_,i)=>[...Array(3).fill((i+1)<<4),...Array(5).fill(0)]).flat();
  for(const [state,edit,held] of [[0,false,64],[0xa0,false,128],[0,1,128],[0,2,128],[0,false,0]]){
    memory.set(seed);
    labels.set(files.get('banks/0B.bin'));
    if(edit)labels.set([0x2e,0x81,6,0xff,0x2e,0x82,...(edit===2?[6,0x2e,0x83]:[]),0],0x32af);
    memory.set(labels,gb.image()+11*0x4000);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram.copyWithin(0x280,0x200,0x220);
    ram[0x2f6]=state;
    const panel=openingMenuPanels(source,8,ram).at(-1);
    const {positions}=openingMenuList(source,panel);
    const cursor=startMenuCursor(source,positions);
    const first=panel.draw+3;
    const inputs=[...Array(100).fill(held),0,0,0,16,0,0,64,64,0,0,0,...directions];
    for(let age=0;age<inputs.length;age++){
      const raw=age<6?8:age<30?0:inputs[age];
      assert.ok(gb.frame(raw));
      const expected=advanceMenuCursor(cursor,raw,age>=first-1);
      if(age>=first)assert.deepEqual(oam.slice(144),expected,'cursor '+[state,edit,held,age]);
    }
  }
  // Compare the first dispatch PC, including the frame of entry, from each row.
  memory.set(seed);
  for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
  const menu=openingMenuPanels(files,8,ram).at(-1);
  const current=startMenuCursor(files,openingMenuList(files,menu).positions);
  for(let age=0;age<50;age++){
    const raw=age<6?8:0;
    assert.ok(gb.frame(raw));
    advanceMenuCursor(current,raw,age>=menu.draw+2);
  }
  const targets=new Set([0x54f8,0x5573,0x55fd,0x5919,0x5a89,0x5df8,0x5eb1]);
  for(let row=0;row<6;row++){
    assert.equal(current.index,row);
    const base=memory.slice();
    for(const key of [1,2,3,0x11,0x21,0x41,0x81,0x82,0x83]){
      memory.set(base);
      const cursor={...current};
      let actual;
      for(let frame=0;frame<8;frame++){
        const raw=frame<2?key:0;
        const expected=advanceMenuCursor(cursor,raw);
        gb.begin_frame(raw);
        let pc;
        while((pc=gb.step())>=0){
          if(targets.has(pc)&&gb.rom_bank()===1)actual??=pc;
        }
        assert.equal(actual,cursor.decision?.pc,'dispatch '+[row,key,frame]);
        if(actual)break;
        assert.deepEqual(oam.slice(144),expected);
      }
      assert.equal(Boolean(actual),key<4);
    }
    memory.set(base);
    for(let frame=0;frame<10;frame++){
      const raw=frame<4?128:0;
      assert.ok(gb.frame(raw));
      advanceMenuCursor(current,raw);
    }
  }
  for(const parent of [0,2])for(const order of [0xe4,0x1b])for(const state of [0,0xa0]){
    memory.set(seed);
    for(let f=12857;f<12908;f++)assert.ok(gb.frame(openingButtons(f)));
    ram[0x2a0]=order;
    ram.copyWithin(0x280,0x200,0x220);
    ram[0x2f6]=state;
    function pulse(key,frames=10){
      for(let f=0;f<frames;f++)assert.ok(gb.frame(f<3?key:0));
    }
    pulse(8,50);
    for(let i=0;i<parent;i++)pulse(128);
    const previous=oam.slice(144);
    const party=partyMenuCursor(files,ram,parent);
    const first=state?21:16;
    for(let f=0;f<28;f++){
      assert.ok(gb.frame(f<3?1:0));
      assert.deepEqual(oam.slice(144),f<first?previous:advanceMenuCursor(party,0));
    }
    const count=state?5:4;
    assert.equal(ram[0x7ca],count);
    assert.deepEqual([...ram.slice(0x380,0x380+2*count)],party.positions);
    function compareDetails(member,label){
      const rows=partyDetailRows(files,ram,member,parent);
      pulse(1,65);
      for(const {x,y,tiles} of rows){
        const at=0x1c00+32*y+x;
        assert.deepEqual(video.slice(at,at+tiles.length),tiles,'detail '+[parent,label,x,y]);
      }
    }
    if(order===0xe4&&!state){
      const before=memory.slice();
      if(parent===0)for(let id=0;id<256;id++){
        memory.set(before);
        ram[0x204]=id;
        compareDetails(0x200,'species '+id);
      }
      for(let id=0;id<256;id+=6){
        memory.set(before);
        ram.set([id,1,id,2,id,47,10,3],0x207);
        for(let i=0;i<6;i++)ram.set([(id+i)&255,[0,9,10,100,254,255][i]],0x20f+2*i);
        compareDetails(0x200,id);
      }
      for(const filled of [false,true])for(const key of [128,16]){
        memory.set(before);
        if(filled)for(let i=0;i<8;i++)ram.set([i+1,i+1],0x20f+2*i);
        const lists=[0,1,2].map(first=>partyDetailRows(files,ram,0x200,parent,first));
        pulse(1,80);
        const cursor=equipmentCursor(files);
        assert.equal(ram[0x7ca],8);
        assert.deepEqual([...ram.slice(0x380,0x390)],cursor.positions);
        for(let f=0;f<160;f++){
          const raw=f<80?key:key===128?64:32;
          assert.ok(gb.frame(raw));
          const view=advanceEquipmentCursor(cursor,raw);
          assert.deepEqual(oam.slice(144),view.oam,'OAM '+[parent,key,f]);
          assert.equal(ram[0x798],2*cursor.queuedFirst,'scroll '+f);
          for(const {x,y,tiles} of lists[view.first]){
            const at=0x1c00+32*y+x;
            assert.deepEqual(video.slice(at,at+tiles.length),tiles,'row '+[parent,key,f,y]);
          }
        }
      }
      // Select the second party member so a reset to the first is detectable.
      memory.set(before);
      pulse(128);
      const partySprite=oam.slice(144);
      const equipment=ram.slice(0x22f,0x23f);
      if(parent===2){
        const person=memory.slice();
        for(const kind of [1,2,3]){
          memory.set(person);
          ram[0x225]=kind;
          pulse(1,80);
          pulse(128,14);
          pulse(128,14);
          const emptySlot=memory.slice();
          const pick={mode:'inventory',sourceSlot:2};
          function confirm(label){
            pulse(1,30);
            assert.equal(ram[0x7ca],17,label);
            const expected=ram.slice();
            const result=openingEquipmentChange(files,pick,ram,0x220,0);
            for(const {at,bytes} of result.writes)expected.set(bytes,at);
            pulse(1,40);
            assert.deepEqual(ram.slice(0x227,0x23f),expected.slice(0x227,0x23f),label);
            assert.deepEqual(ram.slice(0x2b9,0x2bb),expected.slice(0x2b9,0x2bb),label);
            assert.equal(ram[0x7ca],8,label);
            return result.accepted;
          }
          const ids=kind===3?Array.from({length:255},(_,i)=>i):[1,0x35,0x37,0x3d,0x40,0x41,0x76,0x80,0xfe];
          for(const id of ids){
            memory.set(emptySlot);
            ram.set([id,43],0x2b9);
            const label='type '+kind+' item '+id.toString(16);
            const accepted=confirm(label);
            if(kind===2)assert.equal(accepted,false,label);
            if(kind===3){
              assert.ok(accepted,label);
              if(id===1)assert.deepEqual([ram[0x227],ram[0x22b],ram[0x234]],[77,10,21]);
            }
            if(accepted){
              confirm('remove '+label);
              if(kind===3&&id===1)assert.equal(ram[0x2ba],10);
            }
          }
          if(kind===3){
            for(const hp of [1,58,59,60,77]){
              memory.set(emptySlot);
              ram.set([1,1],0x2b9);
              assert.ok(confirm('one use'));
              assert.equal(ram[0x234],0);
              ram[0x227]=hp;
              assert.ok(confirm('remove at HP '+hp));
              assert.equal(ram[0x227],Math.min(hp,59));
              assert.deepEqual([...ram.slice(0x2b9,0x2bb)],[255,255]);
            }
          }
          memory.set(emptySlot);
          pulse(64,14);
          pick.sourceSlot=1;
          ram.set([1,43],0x2b9);
          const replaced=confirm('replace 35 type '+kind);
          if(kind===2){
            assert.equal(replaced,false);
            assert.deepEqual([ram[0x231],ram[0x2b9],ram[0x22e]],[0x35,1,0]);
          }
        }
        memory.set(person);
      }
      pulse(1,80);
      const cursor=equipmentCursor(files);
      function moveSlot(s){
        let view;
        for(let f=0;f<14;f++){
          const raw=f<3?128:0;
          assert.ok(gb.frame(raw));
          view=advanceEquipmentCursor(s,raw);
        }
        assert.deepEqual(oam.slice(144),view.oam);
      }
      function checkExchange(s,choice){
        const pending=memory.slice();
        const expected=ram.slice(0,0x2db);
        const {target,writes}=equipmentExchange(s,ram,0x220,choice);
        for(const {at,bytes} of writes)expected.set(bytes,at);
        pulse(1,70);
        const label=[parent,s.sourceSlot,choice??s.index].join('/');
        assert.deepEqual(ram.slice(0x22f,0x23f),expected.slice(0x22f,0x23f),label);
        assert.deepEqual(ram.slice(0x2b9,0x2db),expected.slice(0x2b9,0x2db),label);
        assert.equal(ram[0x7ca],target==='party'?4:8,label);
        memory.set(pending);
      }
      function checkInventory(s){
        for(let i=0;i<17;i++){
          assert.equal(ram[0x798],Math.max(0,i-7)*2);
          if(i===16){
            for(const [y,tiles] of [[15,[112,113]],[16,[114,115]]]){
              const at=0x1c00+y*32+12;
              assert.deepEqual([...video.slice(at,at+2)],tiles);
            }
          }
          checkExchange(s,i);
          if(i<16)pulse(128,14);
        }
      }
      for(let slot=0;slot<8;slot++){
        if(slot)moveSlot(cursor);
        const start=memory.slice();
        const selection={...cursor};
        const action=equipmentDecision(selection,parent,'A');
        assert.equal(action.index,slot);
        pulse(1,30);
        assert.deepEqual(oam.slice(128,144),action.marker);
        if(action.target==='swap'){
          assert.equal(ram[0x7ce],1);
          assert.equal(ram[0x7ca],8);
          moveSlot(selection);
          const moved=memory.slice();
          const probe={...selection};
          for(let i=probe.index;i>0;i--){
            pulse(64,14);
            for(let f=0;f<14;f++)advanceEquipmentCursor(probe,f<3?64:0);
          }
          for(let i=0;i<8;i++){
            assert.equal(probe.index,i);
            checkExchange(probe);
            if(i<7)moveSlot(probe);
          }
          memory.set(moved);
        }else{
          assert.equal(ram[0x7ca],17);
          assert.deepEqual([...oam.slice(144,146)],[32,56]);
          if(slot===1||slot===2){
            let rejected=0;
            for(let id=0;id<256;id++){
              memory.set(start);
              ram.set([id,id===255?255:42],0x2b9);
              pulse(1,30);
              const expected=ram.slice();
              const change=openingEquipmentChange(files,selection,ram,0x220,0);
              if(!change.accepted)rejected++;
              for(const {at,bytes} of change.writes)expected.set(bytes,at);
              const original=ram.slice(0x227,0x23f);
              if(slot===1&&id===0x76){
                const oldDefense=video.slice(0x1d42,0x1d44);
                for(let f=0;f<45;f++){
                  assert.ok(gb.frame(f<3?1:0));
                  assert.equal(ram[0x22e],f<3?3:73);
                  assert.deepEqual(video.slice(0x1d42,0x1d44),
                    f<6?oldDefense:Uint8Array.of(0x87,0x83));
                }
              }else pulse(1,45);
              const label='equipment '+slot+' item '+id.toString(16);
              assert.deepEqual(ram.slice(0x227,0x23f),expected.slice(0x227,0x23f),label);
              assert.deepEqual(ram.slice(0x2b9,0x2d9),expected.slice(0x2b9,0x2d9),label);
              assert.equal(ram[0x7ca],8,label);
              for(const {x,y,tiles} of partyDetailRows(files,expected,0x220,parent)){
                if(x!==2)continue;
                const at=0x1c00+32*y+x;
                assert.deepEqual(video.slice(at,at+2),tiles,label);
              }
              if(slot===1&&[0x3d,0x3f,0x40,0x76].includes(id)){
                pulse(1,30);
                const undo=openingEquipmentChange(files,selection,ram,0x220,0);
                assert.ok(undo.accepted);
                for(const {at,bytes} of undo.writes)expected.set(bytes,at);
                pulse(1,45);
                assert.deepEqual(ram.slice(0x227,0x23f),original,label);
                assert.deepEqual(expected.slice(0x227,0x23f),original,label);
              }
            }
            assert.equal(rejected,slot===1?0:10);
            memory.set(start);
            pulse(1,30);
          }
          if(slot===0||slot===2){
            checkInventory(selection);
            memory.set(start);
            for(let i=0;i<16;i++)ram.set([1,i+1],0x2b9+2*i);
            pulse(1,30);
            checkInventory(selection);
            memory.set(start);
            pulse(1,30);
          }
          pulse(128);
        }
        const back=equipmentDecision(selection,parent,'B');
        pulse(2,65);
        assert.equal(ram[0x7ca],8);
        assert.equal(ram[0x7ce],0);
        assert.equal(ram[0x798],2*back.first);
        assert.deepEqual(oam.slice(144),advanceEquipmentCursor(selection,0).oam);
        assert.deepEqual(ram.slice(0x22f,0x23f),equipment);
        memory.set(start);
        const exit=equipmentDecision(cursor,parent,'B');
        let reached=false;
        for(let f=0;f<48;f++){
          gb.begin_frame(f<3?2:0);
          let pc;
          while((pc=gb.step())>=0)if(pc===exit.pc&&gb.rom_bank()===1)reached=true;
        }
        assert.ok(reached);
        assert.equal(ram[0x709],1);
        assert.equal(ram[0x798],0);
        assert.deepEqual(oam.slice(144),partySprite);
        pulse(1,65);
        assert.deepEqual(oam.slice(144),advanceEquipmentCursor(equipmentCursor(files),0).oam);
        memory.set(start);
      }
      memory.set(before);
    }
    for(let row=0;row<count;row++){
      const snapshot=memory.slice();
      if(parent===2&&row===4&&order===0xe4){
        // Inject the joining record into the opening menu, without playing to recruitment.
        const data=readFileSync(rom),m=fifthMember(data,state>>4);
        ram.set(data.subarray(0x38000+m.namePC,0x38000+m.namePC+4),0x280);
        const hp=[m.hp&255,m.hp>>8];
        ram.set([m.id,m.type,0,...hp,...hp,...m.stats,...m.slots.flatMap(s=>[s.item,s.uses])],0x284);
        ram.set([1,43],0x2b9);
        pulse(1,80);
        for(let i=0;i<6;i++)pulse(128,14);
        for(let pass=0;pass<2;pass++){
          pulse(1,30);
          assert.equal(ram[0x7ca],17);
          pulse(1,45);
          assert.equal(ram[0x7ca],8);
          assert.deepEqual([...ram.slice(0x29b,0x29d)],[1,43]);
          assert.deepEqual([...ram.slice(0x2b9,0x2bb)],[255,255]);
        }
        memory.set(snapshot);
      }
      compareDetails(row===4?0x280:0x200+32*(order===0xe4?row:3-row),row);
      for(const key of [1,2]){
        memory.set(snapshot);
        const cursor={...party};
        let target,caller,fieldAddress;
        for(let f=0;f<12;f++){
          const raw=f<3?key:0;
          advanceMenuCursor(cursor,raw);
          gb.begin_frame(raw);
          let pc;
          while((pc=gb.step())>=0){
            if(pc===0x5ed)fieldAddress??=gb.source_address();
            if(gb.rom_bank()!==1)continue;
            if(pc===0x54fb||pc===0x5600)caller??=pc;
            if(pc===0x548e||pc===0x5e0d)target??=pc;
          }
          assert.equal(target,cursor.decision?.pc);
          if(key===2&&f===8)assert.deepEqual(oam.slice(144),previous);
        }
        assert.equal(caller,parent===0?0x54fb:0x5600);
        if(key===1){
          assert.equal(ram[0x709],row);
          assert.equal(fieldAddress,0xc000+cursor.decision.member+0x0b);
        }else assert.equal(cursor.decision.restore,parent);
      }
      memory.set(snapshot);
      for(let f=0;f<10;f++){
        const raw=f<3?128:0;
        assert.ok(gb.frame(raw));
        assert.deepEqual(oam.slice(144),advanceMenuCursor(party,raw));
      }
    }
    assert.equal(party.index,0);
  }
  const cases=[{key:1,images:5,close:13140,hold:4},{key:1,images:5,close:13200,hold:5}];
  for(const key of [8,4])for(let images=0;images<=6;images++)cases.push({key,images,close:13140+images,hold:5});
  for(const {key,images,close,hold} of cases){
    memory.set(seed);
    const clock=openingTerrainClock(),input=openingInput(),v=new Uint8Array(8192);
    assert.ok(loadTerrainTiles(files,'4833',v));
    const speeds=[],changes=[],npcChanges=[],overlays=[];
    const open=key===1?12908:12908+images;
    let menu,fieldBg,display,closedMap;
    const switches=[],reads=[],rows=[];
    const panels=key===1?[]:openingMenuPanels(files,key);
    let cursor=0,talk,previous=false,npcActive=false,overlay=false;
    for(let f=12857;f<=close+31;f++){
      if(f===close&&key!==1){
        if(images===5){
          // A separate run changes only the backup, then rewinds to the same input.
          const snapshot=memory.slice(),patched=v.slice(0x1600,0x1800);
          for(const [src,dst] of [[0x1e40,0],[0x1fff,447],[0x1c14,448],[0x1cfb,511]]){
            video[src]^=255;
            patched[dst]^=255;
          }
          // Alter a visible field cell underneath the Window. A redraw from
          // the terrain data on cancel would undo this marker.
          const cell=0x1800+32*(lcd[2]>>3)+(lcd[3]>>3);
          video[cell]^=255;
          for(let i=0;i<=16+2*images;i++){
            assert.ok(gb.frame(i<hold?2:0));
            if(i===11)assert.deepEqual(video.slice(0x1600,0x1800),patched);
          }
          assert.equal(video[cell],fieldBg[cell-0x1800]^255);
          memory.set(snapshot);
        }
        // Change only the reload list after the map has been parsed.
        const at=gb.image()+6*0x4000+map.imageAddress;
        if(images<5)memory[at+images]=255;
        if(images===6)memory[at+5]=memory[at];
      }
      const raw=f>=close&&f<close+hold?(key===1?1:2):openingButtons(f,open,key);
      const keys=sampleInput(input,raw);
      const returned=talk&&Boolean(advanceTalk(talk,keys)&RETURN);
      const start=!talk&&requestTalk(input,keys);
      if(start)talk={phase:'opening',delay:5,count:0,glyphs:[0,0,0,0,...page.codes]};
      const update=terrainFrame(clock,{talk:start,returned,menu:Boolean(keys&12),cancel:Boolean(keys&2),images});
      if(update!==previous)changes.push(f);
      previous=update;
      if(update){
        cursor=animateTerrainRow(v,cursor,map.terrainAnimation);
        speeds.push(map.terrainAnimation);
      }
      if(key!==1&&f===open){
        fieldBg=video.slice(0x1800,0x1c00);
        display=lcd.slice();
      }
      gb.begin_frame(raw);
      let pc,calls=0,npc=false;
      while((pc=gb.step())>=0){
        if((pc===0x5f46||pc===0x5f4e||pc===0x5ecd)&&gb.rom_bank()===1)switches.push([pc,f]);
        if(pc===0x943)reads.push([gb.rom_bank(),gb.destination(),f-open]);
        if(pc===0xb0f&&gb.destination()>=0x9c00){
          rows.push([f-open,gb.source_address(),gb.destination(),gb.byte_count()]);
          if(gb.source_address()===0xc800){
            const panel=panels.find(p=>p.draw===f-open);
            assert.ok(panel,'unexpected Window transfer at +'+(f-open));
            const list=openingMenuList(files,panel)??openingPartyPanel(files,ram,panel);
            if(list)checkList(list);
            const tiles=list?.tiles??lowerMenuTiles(files,ram,panel);
            if(key===8)assert.ok(tiles);
            if(!list&&tiles)assert.deepEqual(ram.slice(0x800,0x800+tiles.length),tiles);
            drawMenuPanel(v,tiles??ram.subarray(0x800),panel);
          }
        }
        if(pc===0x21ea)calls++;
        if(pc===0x3249)npc=true;
      }
      if(npc!==npcActive)npcChanges.push(f);
      npcActive=npc;
      assert.equal(calls,+update,'key '+key+' images '+images+' frame '+f);
      assert.equal(ram[0x439],cursor);
      if(key!==1&&f>=open+3&&f<=close+11){
        if(f===open+3){
          menu=v.slice();
          transferMenuTerrain(menu);
        }
        if(f===open+3||f===close+7){
          const restore=f===close+7;
          transfers.push(Buffer.of(+restore),video.slice());
          const after=video.slice();
          transferMenuTerrain(after,restore);
          results.push(after);
        }
        if(f===open+4){
          const n=gb.destination()-0x9e40;
          assert.ok(n>0&&n<448);
          assert.ok(Buffer.from(video.subarray(0x1e40,0x1e40+n)).equals(menu.subarray(0x1e40,0x1e40+n)));
        }
        if(f>=open+5)assert.ok(Buffer.from(video.subarray(0x1e40)).equals(menu.subarray(0x1e40)));
        if(f>=open+7)for(let i=0;i<8;i++){
          const a=0x1c14+32*i;
          assert.ok(Buffer.from(video.subarray(a,a+8)).equals(menu.subarray(a,a+8)));
        }
        if(f===open+9)menu.set(files.get('banks/04.bin').subarray(0x700,0x800),0x1700);
        if(f===close+8){
          const n=gb.destination()-0x9600;
          assert.ok(n>0&&n<448);
          transferMenuTerrain(menu,true,n);
        }
        if(f===close+9)transferMenuTerrain(menu,true,448);
        if(f===close+11)transferMenuTerrain(menu,true);
        assert.ok(Buffer.from(video.subarray(0x1000,0x1800)).equals(menu.subarray(0x1000,0x1800)),'menu frame '+f);
      }
      if(key!==1&&f>=open){
        openingMenuWindow(v,display,f-open,f-close);
        assert.ok(Buffer.from(video.subarray(0x1800,0x1c00)).equals(fieldBg),'field BG '+f);
        for(const reg of [0,2,3,10,11])assert.equal(lcd[reg],display[reg],'LCD '+reg+' frame '+f);
        if(f>=open+12&&f<=open+35)for(let row=0;row<18;row++){
          const at=0x1c00+row*32;
          assert.deepEqual(video.slice(at,at+20),v.slice(at,at+20),'Window row '+row+' frame '+f);
        }
        if(f===close-1){
          const expectedCells=[];
          for(let y=0;y<18;y++)for(let x=0;x<20;x++){
            const fill=key===8
              ? ((y===0||(y>=11&&y<=14))&&x>=8)||(y>=15&&(x===10||x===11))
              : y>=15;
            const mark=x===14&&(key===8?[3,5,7,9]:[4,7,10,13]).includes(y);
            if(fill||mark)expectedCells.push([x,y,fill?0x75:0x74]);
          }
          assert.deepEqual(menuCells(video),expectedCells);
          closedMap=video.slice(0x1c00);
        }
        if(f>=close)assert.ok(Buffer.from(video.subarray(0x1c00)).equals(closedMap),'window map '+f);
      }
      // Menu graphics temporarily occupy field VRAM. Check the precise
      // overwrite interval and full restoration before animation restarts.
      const differs=!Buffer.from(video.subarray(0x1000,0x1800)).equals(v.subarray(0x1000,0x1800));
      if(differs!==overlay)overlays.push(f);
      overlay=differs;
    }
    const restart=close+(key===1?hold+4:16+images*2);
    if(key!==1){
      assert.deepEqual(reads,panels.map(p=>[11,p.address,p.read]));
      assert.deepEqual(rows,panels.flatMap(({draw,x,y,width,height})=>
        Array.from({length:height},(_,i)=>[draw,0xc800+i*width,0x9c00+(y+i)*32+x,width*256+height-i])));
    }
    assert.deepEqual(switches,key===1?[]:[[0x5f46,open+14],[0x5f4e,open+14],[0x5ecd,close+13]]);
    assert.deepEqual(changes,[12857,12858,12863,open+3,restart]);
    assert.deepEqual(overlays,key===1?[]:[open+9,close+11]);
    assert.deepEqual(npcChanges.slice(-2),key===1?[open+3,restart]:[open+2,restart-1]);
    requests.push(Buffer.of(map.terrain.set,speeds.length,...speeds));
    expected.push(Buffer.of(cursor),video.slice(0x1000,0x1800));
  }
  assert.deepEqual(nativeMenuTerrain(t,transfers),Buffer.concat(results));
  assert.deepEqual(nativeTerrainTiles(t,files,requests),Buffer.concat(expected));
});
