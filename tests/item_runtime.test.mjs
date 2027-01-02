import {surveyNames,checkInnField} from "./inn_field.mjs";
import {checkInnNameMenus} from './inn_name_menu.mjs';
import {checkFifth,toSouthEntrance,throughTower,toApollo} from './route_goddess.mjs';
import {departureEntrance,fifthMember} from '../docs/viewer/party.mjs';
import {enemyRecord} from "../docs/viewer/enemies.mjs";
import {seedDialogueStack,bootSP,seedMenuStack} from './sm83_stack.mjs';
import {reach67} from './travel_to67.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory,evaluate,exits,attributeExits,inspectCell} from '../docs/viewer/maps.mjs';
import {textRun} from '../docs/viewer/text.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);

const local={
  skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false
};
// The 07:61FE terrain fill exceeds the GBS host limit. Raise only the
// test instance's bounded call budget, leaving the shared player unchanged.
function terrainCpu(limit=500000){
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', `budget=${limit};`);
  assert.ok(extended!==source,'Check the SM83 call budget');
  return import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
}

async function machine(bankNumber=1,stops=[],turn=false,observe=null,allowTileMap=false,largeMap=false){
  const reached=[];
  const {createCpu}=await (largeMap?terrainCpu(typeof largeMap==="number"?largeMap:500000):import(cpu));
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const ram=new Uint8Array(65536);
  const call=createCpu(a=>{
    const override=observe?.(a,ram,ram[0x2100],rom);
    if(override!==undefined) return override;
    if(ram[0x2100]===bankNumber && stops.includes(a)){reached.push(a);return 0xc9;}
    if(a===0x5616 && ram[0x2100]===1) return 0xc9; // back to menu
    if(a===0x4074 && ram[0x2100]===13) return 0xc9; // after copying five members
    if(turn && ram[0x2100]===13 && a===0x4361){
      const script=call.save().registers[7];
      reached.push({script});
      assert.ok([2,5,6,7,8,9,10].includes(script));
    }
    if(turn && ram[0x2100]===12 && a===0x20) return 0xc9; // omit text
    if(!turn && ram[0x2100]===13 && (a===0x4361 || a===0x01e3 || a===0x4217))
      return 0xc9; // skip action scripts and post-action call, stop after queue
    if(a<0x4000) return rom[a];
    if(a>=0x8000) return ram[a];
    const bank=ram[0x2100];
    assert.ok(bank===bankNumber || bank===12 || bank===15);
    return rom[(bank-1)*0x4000+a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (allowTileMap && a>=0x9800 && a<0xa000));
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=bankNumber;
  return {rom,ram,call,reached};
}

test('Local SM83: item counters during swaps and recovery',local,async()=>{
  const {rom,ram,call}=await machine();
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  const ids=new Set(rows.filter(r=>r.type===9 && r.event!==255).map(r=>r.event));
  assert.equal(ids.size,65);
  for(const id of ids){
    const initial=rom[0x33e80+id];
    const exempt=Boolean(rom[0x32f82+id*8]&128);
    for(const mode of [0,1,2,3]){
      ram[0xff88]=ram[0x2100]=1;
      ram[0xff9e]=mode;
      ram.set([id,13],0xc20f);
      ram.set([id,15],0xc2b9);
      const state=call.save();
      state.registers.set([0xc2,0x0f,0xc2,0xb9],2);
      call.restore(state);
      call(0x58cd);
      assert.equal(ram[0xc210],!exempt && (mode&1)?7:15);
      assert.equal(ram[0xc2ba],!exempt && (mode&2)?6:13);
    }
    ram[0xc205]=3;
    ram.fill(255,0xc211,0xc21f);
    ram[0xc210]=0;
    const state=call.save();
    state.registers[7]=0;
    call.restore(state);
    call(0x636c);
    assert.equal(ram[0xc210],exempt?0:initial>>1);
  }
});

test('Local SM83: menu selection sets halving flags and drops exhausted equipment',local,async()=>{
  const {rom,ram,call}=await machine();
  const empty=[255,255];
  function swap(){
    ram[0xff9e]=255; // must be cleared by 5685
    call(0x5685);
    return [ram[0xff9e],...ram.slice(0xc20f,0xc211),...ram.slice(0xc2b9,0xc2bb)];
  }
  function exchange(type,equipped,bag){
    ram.fill(0,0xc200,0xc400);
    ram[0xc205]=type;
    ram.set([0xf4,1,0xf4,1,80,80,80,80],0xc207);
    ram.fill(255,0xc20f,0xc21f);
    ram.set(equipped,0xc20f);
    ram.set(bag,0xc2b9);
    return swap();
  }
  for(const n of [1,2,3,13,50]){
    const gear=[0,n], incoming=[6,n];
    const half=n>>1;
    const removed=half?[0,half]:empty;
    assert.deepEqual(exchange(3,gear,empty),[2,...empty,...removed]);
    assert.deepEqual(exchange(3,empty,incoming),[1,6,half,...empty]);
    assert.deepEqual(exchange(3,gear,incoming),[3,6,half,...removed]);
    assert.deepEqual(exchange(0,gear,incoming),[0,...incoming,...gear]);
  }

  // The two transfers are independent. Keep the same RAM for removal.
  for(const n of [1,2,3,4,5,50]){
    assert.deepEqual(exchange(3,empty,[0,n]),[1,0,n>>1,...empty]);
    assert.deepEqual(swap(),[2,...empty,...(n<4?empty:[0,n>>2])]);
  }
  assert.deepEqual(exchange(3,empty,[0x13,1]),[1,0x13,0,...empty]);
  assert.deepEqual(swap(),[2,...empty,...empty]);
  for(const id of [0x53,0x54]){
    assert.deepEqual(exchange(3,empty,[id,1]),[1,id,1,...empty]);
    assert.deepEqual(swap(),[2,...empty,id,1]);
    assert.deepEqual(exchange(3,[id,0],empty),[2,...empty,...empty]);
  }
  assert.deepEqual(exchange(3,[0,1],[0x53,13]),[3,0x53,13,...empty]);
  assert.deepEqual(exchange(3,[0x53,13],[0,1]),[3,0,0,0x53,13]);
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  for(const id of new Set(rows.filter(r=>r.type===9 && r.event!==255).map(r=>r.event))){
    const initial=rom[0x33e80+id];
    const exempt=rom[0x32f82+id*8]&128;
    const worn=exempt?initial:initial>>1;
    const left=exempt?worn:worn>>1;
    assert.deepEqual(exchange(3,empty,[id,initial]),[1,id,worn,...empty],id.toString(16));
    assert.deepEqual(swap(),[2,...empty,...(left?[id,left]:empty)],id.toString(16));
  }
});

test('Local SM83: battle writeback of depleted slots by member type and item ID',local,async()=>{
  const {ram,call}=await machine(13);
  for(const order of [0xe4,0x1b]){
    ram[0xc2a0]=order;
    for(const [initial,remaining] of [[1,0],[1,1],[0,0],[254,254]]){
      for(let base=0;base<256;base+=8){
        const item=(member,slot)=>(base+member*37+slot)&255;
        for(let member=0;member<5;member++){
          const record=0xc200+32*member;
          ram[record+5]=member%4;
          ram[record+7]=100;
          for(let slot=0;slot<8;slot++)
            ram.set([item(member,slot),initial],record+15+slot*2);
        }
        call(0x405b);
        for(let pos=0;pos<5;pos++){
          const battle=0xd000+256*pos;
          const member=pos===4?4:(order>>(2*pos))&3;
          assert.equal(ram[battle+11],member%4);
          for(let slot=0;slot<8;slot++){
            const offset=battle+18+slot*3;
            assert.deepEqual([...ram.slice(offset,offset+3)],[item(member,slot),0,initial]);
            // Supply the action result. No battle script or turn is run here.
            ram[offset+2]=remaining;
          }
        }
        call(0x437e);
        for(let member=0;member<5;member++){
          for(let slot=0;slot<8;slot++){
            const id=item(member,slot), offset=0xc20f+member*32+slot*2;
            const lost=remaining===0 && member%4<2 && id<128;
            const expected=lost?[255,255]:[id,remaining];
            assert.deepEqual([...ram.slice(offset,offset+2)],expected);
          }
        }
      }
    }
  }
});

test('Local SM83: queued actions consume equipment before battle writeback',local,async()=>{
  const {ram,call}=await machine(13);
  ram[0xc2a0]=0xe4;
  ram[0xd501]=1; // keep the opposing side active
  for(let member=0;member<5;member++){
    const record=0xc200+32*member;
    ram[record+5]=member%4;
    ram[record+7]=100;
  }
  function run({count=1,lo=1,hi=0,flags=0,active=1,selected=true,repeat=false}={}){
    for(let m=0;m<5;m++){
      for(let i=0;i<8;i++) ram.set([i%2?0x80:0x7f,count],0xc20f+m*32+i*2);
    }
    call(0x405b);
    for(let m=0;m<4;m++){
      const battle=0xd000+m*256;
      ram[battle+1]=active;
      for(let n=0;n<2;n++){
        ram.set([n,m],0xd803+2*(2*m+n));
        const action=battle+0x40+n*8;
        ram[action]=flags;
        ram.set([lo,hi,0,selected?2*m+(repeat?0:n):255],action+3);
      }
    }
    ram[0xd813]=255;
    call(0x417b);
  }
  for(const [options,left] of [
    [{},0],[{count:2},1],[{count:0xfe},0xfe],[{count:0},255],
    [{lo:255},1],[{lo:14,hi:1},1],[{lo:14,hi:0},0],
    [{lo:15,hi:1},1],[{lo:15,hi:0},0],[{lo:15,hi:2},0],
    [{lo:1,hi:1},0],[{selected:false},1],[{active:0},1],
    [{flags:0x80},1],[{flags:0x10},1]
  ]){
    run(options);
    for(let m=0;m<4;m++)
      for(let i=0;i<8;i++)
        assert.equal(ram[0xd014+m*256+i*3],(i>>1)===m?left:(options.count??1));
    call(0x437e);
    for(let m=0;m<4;m++){
      for(let i=0;i<8;i++){
        const id=i%2?0x80:0x7f;
        const uses=(i>>1)===m?left:(options.count??1);
        const lost=uses===0 && m<2 && id<128;
        const p=0xc20f+m*32+i*2;
        assert.deepEqual([...ram.slice(p,p+2)],lost?[255,255]:[id,uses],
          JSON.stringify({options,m,i}));
      }
    }
  }
  // Synthetic repeated selection tests the arithmetic, not menu legality.
  for(const [count,left] of [[2,0],[1,255],[0xfe,0xfe]]){
    run({count,repeat:true});
    assert.equal(ram[0xd014],left);
    assert.equal(ram[0xd017],count);
  }
});

test('Local SM83: battle menu scans eight slots and rejects depleted selections',local,async()=>{
  const {rom,ram,call,reached}=await machine(1,[0x6b81,0x6b93,0x6b9f,0x6bed]);
  ram[0xff8b]=1;
  for(let id=0;id<255;id++){
    const usable=Boolean(rom[0x32f80+8*id]&1);
    for(const count of [0,1,254]){
      for(let slot=0;slot<8;slot++){
        const m=slot%5, base=0xd000+m*256;
        ram[0xc709]=m;
        ram.fill(255,base+18,base+42);
        ram.set([id,0,count],base+18+3*slot);
        reached.length=0;
        call(0x6b53);
        assert.equal(reached.pop(),usable && count ? 0x6b93 : 0x6b81);
        ram[0xff8c]=slot;
        ram[0xff9f]=0;
        ram.fill(255,base+0x43,base+0x47);
        call(0x6bac);
        assert.equal(reached.pop(),usable && count ? 0x6bed : 0x6b9f);
        assert.equal(ram[0xff9f],usable && count ? 0 : 0x13);
        assert.equal(ram[base+0x46],count ? slot : 255);
        assert.equal(ram[base+0x43],count ? id : 255);
      }
    }
  }
});

test('Local SM83: battle status seeds action IDs before menu selection',local,async()=>{
  const {ram,call}=await machine(13);
  const menu=await machine(1);
  menu.ram[0xff8b]=1;
  ram[0xd501]=1;
  ram.set([0,0,255],0xd803);
  for(let flags=0;flags<256;flags++){
    ram[0xd001]=1;
    ram[0xd014]=1;
    ram.set([flags,0,0,7,0,0,0],0xd040);
    menu.ram[0xd040]=flags;
    menu.call(0x6cea);
    assert.equal(menu.call.save().registers[7],flags&0x9b);
    call(0x4579);
    const pair=flags&1?[15,1]:flags&2?[14,1]:[255,0];
    assert.deepEqual([...ram.slice(0xd043,0xd045)],pair,flags.toString(16));
    call(0x417b);
    assert.equal(ram[0xd014],1);
  }
});

test('Local SM83: status actions resolve to paralysis and sleep battle messages',local,async()=>{
  const {rom,ram,call}=await machine(13);
  const text=await machine(11);
  const {textRun}=await import('../docs/viewer/text.mjs');
  function message(id,skip){
    // Battle mode and BC from the setup at 00:0820.
    const state=text.call.save();
    text.ram[0xffa0]=rom[0x821];
    state.registers.set([rom[0x824],rom[0x823]]);
    text.call.restore(state);
    text.ram[0xd90c]=id;
    text.call(0x07e0);
    const pc=text.ram[0xffa2]+256*text.ram[0xffa3];
    assert.equal(pc,rom.readUInt16LE(0x2e8a0+2*id));
    return textRun(rom,11,pc+skip).text;
  }
  for(const [flag,action,handler,mask,active,recovered] of [
    [2,0x10e,0x5463,0xfd,'マヒしている','マヒが　とけた'],
    [1,0x10f,0x5488,0xfe,'ねている','めが　さめた']
  ]){
    ram[0xc2a0]=0xe4;
    ram[0xc206]=flag;
    ram[0xc207]=100;
    call(0x405b);
    assert.equal(ram[0xd040],flag);
    call(0x4579);
    const id=ram[0xd043]+256*ram[0xd044];
    assert.equal(id,action);
    const entry=0x2c000+0x6f80+8*id;
    const pc=rom.readUInt16LE(0x2c000+0x53e1+2*rom[entry+3]);
    assert.equal(pc,handler);
    // Inspect script operands without executing the battle script interpreter.
    const script=0x2c000+pc;
    for(const offset of [0,0x1c])
      assert.deepEqual([...rom.slice(script+offset,script+offset+4)],[0xa0,0x0c,0xd9,0xcc]);
    assert.equal(message(rom[script+4],5),active);
    assert.deepEqual([...rom.slice(script+0x12,script+0x19)],[0,6,12,6,0xc5,mask,31]);
    assert.equal(message(rom[script+0x20],0),recovered);
  }
});

test('Local SM83: battle script dispatch and recovery across all random table positions',local,async()=>{
  const {rom,ram,call,reached}=await machine(12,[0x20]); // omit message display
  const battle=await machine(13);
  const random=rom.subarray(0x3c000,0x3c100);
  assert.equal(new Set(random).size,256);
  for(const [flag,after,id,threshold,active,clear,hits] of [
    [2,0,0x10e,15,0x18,0x4f,48],
    [1,0,0x10f,30,0x1a,0x50,93],
    [3,2,0x10f,30,0x1a,0x50,93] // synthetic overlap: sleep clears independently
  ]){
    let recovered=0;
    for(let seed=0;seed<256;seed++){
      const member=seed%5, status=0xd040+member*256;
      ram[0xd50a]=255; // return after the action
      ram[0xc0a6]=seed;
      battle.ram[0xd001+member*256]=1;
      battle.ram[status]=flag;
      battle.call(0x4579);
      ram.set(battle.ram.subarray(status,status+8),status);
      ram[0xff8b]=1;
      ram.set([0,0,member],0xd802); // queue index, action, party position
      ram.fill(255,0xcf06,0xcf15);
      ram[0xcf24]=255; // dispatch must fetch the threshold
      const state=call.save();
      state.registers.set([0x52,0x32],2);
      call.restore(state);
      call(0x4000);
      assert.equal(ram[0xcf13]+256*ram[0xcf14],id);
      const index=(seed+1)&255;
      assert.equal(ram[0xc0a6],index);
      assert.equal(ram[0xcf24],threshold);
      const hit=random[index]%101<=threshold;
      assert.equal(ram[status],hit?after:flag);
      assert.equal(ram[0xd90c],hit?clear:active);
      assert.equal(reached.length,hit?2:1);
      reached.length=0;
      if(ram[status]===after) recovered++;
    }
    assert.equal(recovered,hits);
  }
});

test('Local SM83: recovery consumes the queued action before next turn input',local,async()=>{
  const {ram,call,reached}=await machine(13,[0x01e3,0x01d7,0x412a],true);
  const menu=await machine(1,[0x6b4d,0x6b1d,0x6b37]);
  function canSelect(){
    menu.ram[0xff8b]=1;
    menu.ram[0xd040]=ram[0xd040];
    menu.reached.length=0;
    menu.call(0x6b11);
    if(menu.reached[0]===0x6b37) return false;
    assert.deepEqual(menu.reached,[0x6b4d,0x6b1d]);
    return true;
  }
  for(const flag of [1,2,3]) for(let seed=0;seed<256;seed++){
    const sleep=flag&1;
    const roll=menu.rom[0x3c000+((seed+1)&255)]%101;
    const after=roll<=(sleep?30:15) ? flag&~(sleep?1:2) : flag;
    ram.fill(0,0xc000,0xe000);
    ram[0xc0e4]=0x3e; // bank-call trampoline: LD A,bank / JP address
    ram[0xc0e6]=0xc3;
    ram[0xff8b]=1;
    ram[0xd000]=ram[0xd001]=ram[0xd501]=1;
    ram[0xd50a]=255;
    ram[0xc0a6]=seed;
    ram[0xd040]=flag;
    ram[0xd014]=1;
    ram.set([0,0,255],0xd803);
    call(0x4579);
    assert.equal(canSelect(),false);
    reached.length=0;
    call(0x417b);
    assert.deepEqual(reached,[{script:5},0x01e3,{script:6},0x01e3,{script:7},0x01d7,0x412a]);
    assert.equal(ram[0xd040],after);
    assert.equal(ram[0xd014],1);
    assert.equal(ram[0xd848],1);
    assert.equal(ram[0xd802],0);
    assert.equal(ram[0xd803],255);
    assert.deepEqual([...ram.slice(0xd043,0xd045)],after===0?[255,0]:[after&1?15:14,1]);
    assert.equal(canSelect(),after===0);
  }
});

test('Local SM83: an earlier cure leaves the queued sleep or paralysis action intact',local,async()=>{
  const log=[];
  const {rom,ram,call,reached}=await machine(13,[0x01e3,0x4217],true,(a,r,bank)=>{
    if(bank===13 && a===0x41bd) log.push([r[0xd802],r[0xd140],r[0xd143],r[0xd144],r[0xd90c],r[0xc0a6]]);
  });
  const cures=[];
  for(let id=0;id<256;id++){
    const base=0x32f80+8*id;
    if(rom[base+3]===2) cures.push([id,rom[base]&1,rom[base+4]]);
  }
  assert.deepEqual(cures,[[0x1f,1,0xdf],[0x20,1,0xbf],[0x42,0,0xef],[0xf4,0,0]]);
  for(const [id] of cures) for(const flag of [1,2]) for(let seed=0;seed<256;seed++){
    ram.fill(0,0xc000,0xe000);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff8b]=1;
    ram[0xd000]=ram[0xd001]=ram[0xd100]=ram[0xd101]=ram[0xd501]=1;
    ram[0xd50a]=255;
    ram[0xc0a6]=seed;
    ram[0xd140]=flag;
    ram[0xd114]=1;
    ram.set([0,0,0,1,255],0xd803);
    call(0x4579);
    // Inject member 0's action targeting member 1, bypassing menu eligibility.
    ram.set([id,0,1,0],0xd043);
    ram.set([id,0,5],0xd012);
    log.length=reached.length=0;
    call(0x417b);
    const sleep=flag===1, action=sleep?15:14, recovery=sleep?80:79;
    const next=(seed+1)&255;
    const success=rom[0x3c000+next]%101<=(sleep?30:15);
    const remaining=id===0xf4?0:flag;
    assert.deepEqual(log,[
      [0,remaining,action,1,id===0xf4?recovery:41,seed],
      [1,success?0:remaining,action,1,success?recovery:(sleep?26:24),next]
    ]);
    assert.equal(ram[0xd114],1);
    assert.equal(reached.at(-1),0x4217);
  }
});

test('Local SM83: field cure targets a single party member and spends a use only on change',local,async()=>{
  // Skip target UI, text and redraw. FF8B=0 selects the field branch of script 05.
  const {ram,call,reached}=await machine(1,[0x5e6c,0x01b9,8,0x6647,0x5efe]);
  for(const [id,mask] of [[0xf4,0],[0x42,0xef],[0x1f,0xdf],[0x20,0xbf]]){
    for(let flag=0;flag<256;flag++) for(const order of [0xe4,0x1b]){
      ram.fill(0,0xc000,0xe000);
      reached.length=0;
      ram[0xc0e4]=0x3e;
      ram[0xc0e6]=0xc3;
      ram[0xc2a0]=order;
      const actor=0xc200+32*(order&3);
      const target=0xc200+32*((order>>2)&3);
      ram[actor+15]=ram[0xcff0]=id;
      ram[actor+16]=5;
      ram[actor+6]=2;
      ram[target+6]=flag;
      ram[actor+7]=ram[target+7]=100;
      ram[0xff8c]=1;
      call(0x5bc6);
      const changed=(flag&mask)!==flag;
      assert.deepEqual(reached,[0x5e6c,0x01b9,changed?0x5e6c:8,0x6647]);
      assert.deepEqual([...ram.slice(0xcff2,0xcff5)],[0,1,changed?0:1]);
      assert.equal(ram[target+6],flag&mask);
      assert.equal(ram[actor+6],2);
      assert.equal(ram[actor+16],changed?4:5);
    }
  }
});

test('Local SM83: enemy script 02 skips field-only cure and wraps the slot search',local,async()=>{
  const reads=[];
  const {ram,call,rom}=await machine(13,[0x405b],true,(pc,r,bank)=>{
    if(bank===12 && pc===0x48b7) reads.push(r[0xcf04]);
  });
  const owners=[];
  for(let id=0;id<256;id++){
    ram[0xd500]=1;
    ram[0xd50a]=id;
    call(0x4038);
    const count=ram[0xd849]+1;
    const slots=Array.from({length:count},(_,i)=>ram[0xd512+3*i]);
    assert.deepEqual(slots,enemyRecord(rom,id).abilities);
    if(slots.includes(0xf4)) owners.push([id,slots.indexOf(0xf4)]);
  }
  assert.deepEqual(owners,[[0x0e,3],[0x81,4],[0x90,5]]);
  const paths=new Map([[0x0e,[3,4]],[0x81,[4,5,6,7,0]],[0x90,[5,6]]]);
  for(const [id,slot] of owners){
    let hits=0;
    for(let seed=0;seed<256;seed++){
      ram.fill(0,0xc000,0xe000);
      ram[0xc0e4]=0x3e;
      ram[0xc0e6]=0xc3;
      ram[0xff8b]=1;
      ram[0xd000]=ram[0xd001]=ram[0xd500]=ram[0xd501]=1;
      ram[0xd50a]=id;
      ram[0xc0a6]=seed;
      call(0x4038);
      const s=call.save();
      s.registers[7]=2;
      call.restore(s);
      reads.length=0;
      call(0x4361);
      const selected=ram[0xd546];
      assert.equal(selected,reads.at(-1));
      assert.equal(ram[0xd543],ram[0xd512+3*selected]);
      assert.notEqual(ram[0xd543],0xf4);
      for(const i of reads){
        const flags=rom[0x32f80+8*ram[0xd512+3*i]];
        assert.equal(flags&1,i===selected?1:0);
      }
      if(reads.includes(slot)){
        assert.deepEqual(reads,paths.get(id));
        hits++;
      }
    }
    assert.equal(hits,{14:16,129:8,144:4}[id]);
  }
});

function feedMonster({rom,ram,call,reached},before,enemy,seed,slots){
  ram.fill(0,0xc000,0xe000);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xc2a0]=0xe4;
  ram[0xc204]=ram[0xd00a]=before;
  ram[0xc205]=ram[0xd00b]=2;
  ram.set(slots,0xc20f);
  ram[0xd500]=1;
  ram[0xd50a]=enemy;
  ram[0xff8c]=0;
  ram[0xc0a6]=seed;
  reached.length=0;
  call(0x4292);
}

test('Local SM83: initial monster choices reach removable abilities through indexed battles',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const select=await machine(1,[0x5df8,8,0x5f0e,0x01b9],false,(pc,r,bank,rom)=>{
    if(bank===13&&pc>=0x4000&&pc<0x8000)return rom[12*0x4000+pc];
  });
  const {files}=await importProject(new Blob([select.rom]));
  const starters=new Map();
  for(let i=0;i<8;i++){
    select.ram[0xff8c]=i;
    select.call(0x611c);
    const member=select.ram.slice(0xc200,0xc220);
    assert.equal(member[4],0xf0+i);
    if(member[5]===2)starters.set(member[4],member);
  }
  assert.deepEqual([...starters.keys()],[0xf5,0xf6,0xf7]);
  const battle=await machine(13,[0x01dd,0x4349,0x2b82,0x4038],true);
  const {ram,rom,call,reached}=battle;
  const targets=[0x1b,0x1c,0x1d,0x9d,0xdf];
  const indexed=new Set();
  for(const [path,formation] of files){
    if(!path.startsWith('formations/')||!formation.maps.length)continue;
    for(const group of formation.groups)if(group.max)indexed.add(group.enemy);
  }
  const direct=new Set(),unlisted=[];
  for(const member of starters.values())for(let enemy=0;enemy<256;enemy++){
    feedMonster(battle,member[4],enemy,6,member.slice(15,31));
    if(!ram[0xd846]||!targets.includes(ram[0xc204]))continue;
    if(indexed.has(enemy))direct.add(ram[0xc204]);
    else if(ram[0xc204]===0x1d)unlisted.push([member[4],enemy]);
  }
  assert.deepEqual([...direct].sort((a,b)=>a-b),[0x1b,0x1c,0x9d]);
  assert.deepEqual(unlisted,[[0xf6,0x18],[0xf6,0x1d],[0xf7,0x86]]);

  function win(member,map,formation,meat,after,expectedHits){
    const index=files.get('battles/'+map+'.json');
    ram.fill(0,0xc000,0xe000);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xc2a0]=0xe4;
    ram.set(member,0xc200);
    ram[0xd00a]=member[4];
    ram[0xd00b]=2;
    assert.ok(index.slots.some(s=>s.formation===formation&&s.weight>0));
    ram[0xc454]=index.row;
    for(let seed=0;seed<256;seed++){
      ram[0xc0aa]=seed;
      call(0x2ae6);
      if(call.save().registers[1]===formation)break;
    }
    assert.equal(call.save().registers[1],formation);
    reached.length=0;
    call(0x2b14);
    call(0x4010);
    assert.deepEqual(reached,[0x2b82,0x4038]);
    return reward(map,meat,after,expectedHits);
  }
  function reward(map,meat,after,expectedHits){
    // Skip combat, keeping the original group counts for reward selection.
    for(let i=0;i<3;i++)ram[0xd501+256*i]=0;
    ram[0xff8b]=1;
    ram[0xff8c]=0;
    const initial=ram.slice();
    let result,hits=0;
    for(let seed=0;seed<256;seed++){
      ram.set(initial);
      ram[0xc0a6]=seed;
      reached.length=0;
      call(0x4292);
      if(!ram[0xd845]||ram[0xcf10]!==meat)continue;
      assert.equal(ram[0xd846],1);
      assert.equal(ram[0xc204],after);
      result=ram.slice(0xc200,0xc220);
      hits++;
    }
    assert.equal(hits,expectedHits,map);
    assert.ok(result,map);
    return result;
  }
  const field=await machine();
  function remove(member,slot,item,uses){
    const menu=field.ram;
    menu.set(member,0xc200);
    menu[0xc2a0]=0xe4;
    menu[0xc350]=slot;
    menu.set([255,255],0xc2b9);
    field.call(0x5685);
    assert.deepEqual([...menu.slice(0xc2b9,0xc2bb)],[item,uses]);
    assert.deepEqual([...menu.slice(0xc20f+slot*2,0xc211+slot*2)],[255,255]);
  }
  remove(win(starters.get(0xf5),'5FF9',0x6a,0x2a,0x9d,33),3,0,50);
  remove(win(starters.get(0xf6),'5F24',0x5f,0x1b,0x1b,50),1,0x9e,30);
  remove(win(starters.get(0xf6),'62D3',0xfc,0x1c,0x1c,50),4,0x9e,30);
  const flower=win(starters.get(0xf5),'4F06',0x2a,0x46,5,48);
  // Carry the actual transformed member into the field, including its abilities.
  assert.ok(files.get('battles/62EA.json').events.some(e=>e.argument===0x8e&&e.bank===10&&e.pc===0x6329));
  const packed=Symbol('battle party ready');
  let normalReturn=false;
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x2cbe]);
  const trace=[];
  const {ram:r,call:run}=await routeMachine((pc,r,bank)=>{
    if(skip.has(pc))return 0xc9;
    if(pc===0x710)trace.push(r[0xffa2]+256*r[0xffa3]);
    if(pc===0x2b14)trace.push(run.save().registers[1]);
    if(normalReturn && (pc===0x1535 || pc===0x3c93))return 0xc9;
    if(normalReturn && bank===13 && pc===0x4000){
      r[0xc763]=0;
      r[0xff8b]=0;
      return 0xc9;
    }
    if(bank===13&&pc===0x4074)throw packed;
  },true,true);
  const base=run.save();
  for(let progress=0;progress<16;progress++){
    run.restore(base);
    r.fill(0);
    r[0xff88]=r[0x2100]=7;
    r.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(r);
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    r.set(flower,0xc200);
    r[0xc2a0]=0xe4;
    r[0xc2fc]=progress;
    for(const ptr of [0xc2a5,0xc44b])r.set([0xea,0x62],ptr);
    r.set([0,0,80,64],0xc42c);
    run(0x1b00);
    const visible=progress<=4;
    assert.equal(r[0xd000+41*64+40]>>7,Number(visible));
    r.set([35,38,80,64],0xc42c);
    r[0xc436]=r[0xc438]=1;
    r.fill(255,0xc442,0xc444);
    r[0xff89]=1;
    run(0x3039);
    assert.equal(r[0xc442]===0xb8&&r[0xc443]===1,visible);
    if(!visible)continue;
    trace.length=0;
    const before=r.slice(),regs=run.save();
    assert.throws(()=>run(0x391d),e=>e===packed);
    assert.deepEqual(trace,[0x6329,0x8e]);
    assert.deepEqual([r[0xc7f3],r[0xd00a],r[0xd00b],r[0xd50a]],[0x8e,5,2,0xbd]);
    ram.set(r.subarray(0xc000,0xe000),0xc000);
    remove(reward('62EA',0xbd,0x1d,256),4,0x9e,30);

    // Replay the conversation with a normal battle return, preserving the field.
    r.set(before);
    run.restore(regs);
    normalReturn=true;
    trace.length=0;
    run(0x391d);
    normalReturn=false;
    assert.deepEqual(trace,[0x6329,0x8e,0x632b,0x632c,0x632e,0x632f]);
    assert.equal(r[0xc2fc]&15,progress+1);
    assert.equal(r[0xd000+41*64+40]>>7,Number(progress<4));
  }
});

test('Local SM83: scan type 02 forms and all enemy IDs for the six removable slots',local,async()=>{
  const battle=await machine(13,[0x01dd,0x4349],true);
  const {rom,ram}=battle;
  const hits=new Map([0x1b,0x1c,0x1d,0x9d,0xdf].map(id=>[id,0]));
  const empty=new Uint8Array(16).fill(255);
  const {addBattles}=await import('../docs/viewer/battles.mjs');
  const files=new Map();
  addBattles(files,rom,[]);
  const enemies=new Set([...files].filter(([path])=>path.startsWith('enemies/')).map(([,e])=>e.id));
  const filtered=new Map(hits);
  const results=new Set();
  let pairs=0;
  for(let before=0;before<=0xe0;before++){
    if(rom[0x36f80+10*before]>>4!==2)continue;
    for(let enemy=0;enemy<256;enemy++){
      pairs++;
      feedMonster(battle,before,enemy,6,empty);
      if(!ram[0xd846])continue;
      const id=ram[0xc204];
      assert.equal(id,ram[0xd847]);
      results.add(id);
      if(!hits.has(id))continue;
      hits.set(id,hits.get(id)+1);
      if(before<180&&enemy<180&&enemies.has(enemy))filtered.set(id,filtered.get(id)+1);
    }
  }
  assert.equal(pairs,49152);
  assert.deepEqual([...filtered.values()],[179,252,144,132,0]);
  assert.equal(results.size,183);
  assert.deepEqual([...hits.values()],[179,252,344,145,0]);
});

// Save only to a private SRAM array. Stop unexpected dialogue commands
// immediately after their first operand, before they can open another menu.
async function checkInnName(rom,party){
  const {createCpu}=await import(cpu);
  const ram=new Uint8Array(65536);
  let enabled=false,printing=false;
  const stop=Symbol('name dispatch');
  let dispatch;
  const call=createCpu(a=>{
    if(printing && [0x1330,0x0fb7].includes(a)){
      dispatch=[a,call.save().registers[7],ram[0xffa2]+256*ram[0xffa3]];
      throw stop;
    }
    if(a<0x8000)return rom[a];
    if(a>=0xa000 && a<0xc000)assert.ok(enabled);
    return ram[a];
  },(a,v)=>{
    if(a===0){enabled=v===10;return;}
    assert.ok(a>=0xc000 || (enabled && a>=0xa000));
    ram[a]=v;
  },bootSP,0,0);
  const initial=call.save();
  function run(pc,value=0){
    const state={...initial,registers:initial.registers.slice()};
    state.registers[7]=value;
    call.restore(state);
    call(pc);
    assert.ok(!enabled);
  }
  const name=party.slice(0xc220,0xc224);
  assert.equal(rom.readUInt16LE(0x13d7+2*0x1f),0x100b);
  assert.equal(rom.readUInt16LE(0x13d7+2*0x1e),0x1323);
  assert.equal(rom.readUInt16LE(0x13d7+2*0x32),0x0fb6);
  function print(){
    checkInnNameMenus(createCpu,rom,ram);
    const before=ram.slice();
    dispatch=null;
    printing=true;
    ram.set([0x1f,6],0xc900);
    ram.set([0,0xc9],0xffa2);
    ram.set([0,0xca],0xc781);
    ram.fill(0,0xc785,0xc78a);
    ram.fill(0,0xca00,0xca04);
    if(name[0]===0xab){
      run(0x070c);
      assert.deepEqual(ram.slice(0xca00,0xca04),name);
    }else{
      assert.throws(()=>run(0x070c),e=>e===stop);
      assert.deepEqual(dispatch,[name[0]===0x1e?0x1330:0x0fb7,name[1],0xc787]);
      assert.equal(ram[0xca00],0);
    }
    assert.deepEqual(ram.slice(0xc785,0xc789),name);
    printing=false;
    ram.set(before);
  }
  for(let slot=0;slot<3;slot++){
    ram.fill(0);
    ram.set(party.subarray(0xc200,0xc380),0xc200);
    ram[0xff88]=ram[0x2100]=1;
    print();
    run(0x67b6,slot);
    const at=0xa020+slot*0x180;
    assert.deepEqual(ram.slice(at,at+4),name);
    ram.fill(0,0xc000,0xe000);
    run(0x6759,slot);
    assert.deepEqual(ram.slice(0xc220,0xc224),name);
    print();
  }
}

const nameTrace='w/build/opening_trace.wasm';
test('Local SM83: inn name command 32 across all selectable second characters',{
  skip:local.skip || (!existsSync(nameTrace) && 'build opening_trace.wasm with sh tools/build_reference.sh --trace')
},async()=>{
  const battle=await machine(13,[0x01dd,0x4349],true);
  const {rom,ram}=battle;
  const {nameCodes}=await import('./inn_names.mjs');
  const codes=await nameCodes(readFileSync(nameTrace),rom);
  for(const id of [0xab,0xbc,0xcd,0xde])assert.ok(codes.has(id));
  for(let seed=0;seed<256;seed++){
    feedMonster(battle,0,0x48,seed,new Uint8Array(16).fill(255));
    if(ram[0xd845])break;
  }
  assert.deepEqual([ram[0xc204],ram[0xc215],ram[0xc216]],[0x9d,0,50]);
  const {createCpu}=await terrainCpu(1000000);
  surveyNames(createCpu,rom,ram.slice(0xc200,0xc220),3,codes);
});

test('Local SM83: removable abilities after eating meat, inn name dispatch and save reload',local,async()=>{
  const battle=await machine(13,[0x01dd,0x4349],true);
  const {rom,ram,reached}=battle;
  const field=await innMachine();
  const {createCpu}=await terrainCpu(1000000);
  field.answer(0);
  // 0C:7900, 36 groups of 16 levels. Check the ordinary table separately
  // from special cases in script 09.
  const table=new Set(rom.subarray(0x33900,0x33b40));
  assert.equal(table.has(0xdf),false);
  for(const [before,enemy,after,slot,item] of [
    [5,0x65,0x1b,1,0x9e],[5,0x67,0x1c,4,0x9e],
    [9,0x64,0x1d,4,0x9e],[0,0x48,0x9d,3,0]
  ]){
    assert.ok(table.has(after));
    const next=enemyRecord(rom,after);
    const expected=new Uint8Array(16).fill(255);
    next.abilities.forEach((id,i)=>expected.set([id,rom[0x33e80+id]],2*i));
    assert.equal(expected[slot*2],item);
    // Fill even unused slots to expose stale data after the change.
    const spent=Uint8Array.from({length:16},(_,i)=>i%2?(i+1)/2:0xf4);
    let changed=0,member;
    for(let seed=0;seed<256;seed++){
      feedMonster(battle,before,enemy,seed,spent);
      if(!ram[0xd845])continue;
      changed++;
      member=ram.slice(0xc200,0xc220);
      assert.deepEqual(reached,[{script:8},0x01dd,{script:9},0x4349]);
      assert.deepEqual([ram[0xd846],ram[0xd847],ram[0xc204]],[1,after,after]);
      assert.deepEqual(ram.slice(0xc20f,0xc21f),expected);
    }
    assert.equal(changed,66);
    checkInnField(createCpu,rom,member,slot,item);
    const menu=field.ram;
    menu.set(member,0xc200);
    menu[0xc2a0]=0xe4;
    menu[0xc350]=slot;
    menu.set([255,255],0xc2b9);
    field.call(0x5685);
    assert.equal(menu[0xffb2],0x37);
    assert.deepEqual(menu.slice(0xc2b9,0xc2bb),expected.slice(slot*2,slot*2+2));
    expected.fill(255,2*slot,2*slot+2);
    assert.deepEqual(menu.slice(0xc20f,0xc21f),expected);
    // The native ID is now in the bag. Does the inn stop after eight misses?
    menu.set([0xab,0xbc,0xcd,0xde],0xc220);
    field.answer(1);
    field.call(0x5012);
    assert.deepEqual([...menu.slice(0xc220,0xc224)],[0xab,0xbc,0xcd,0xde]);
    await checkInnName(rom,menu);
    field.answer(0);
    field.call(0x5012);
    assert.deepEqual(menu.slice(0xc20f,0xc21f),expected);
    assert.deepEqual([...menu.slice(0xc220,0xc224)],[rom[0x33e80+item],0xbc,0xcd,0xde]);
    await checkInnName(rom,menu);
    assert.deepEqual([...menu.slice(0xc2b9,0xc2bb)],[item,rom[0x33e80+item]]);
  }
});

// Use the transformed member unchanged, selecting the sixth ability and destination F.
async function useUnicornTeleport(party,rom){
  const keys=[...Array(15).fill(16),1];
  const {ram,call}=await routeMachine(pc=>{
    if([0x5eb1,0xa4,0x18,0x1a9,0x1ad,0x191b,0x2d00,0x1a6f,0x3249,0x212c,0x2178,
      0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570].includes(pc)) return 0xc9;
    if(pc===0x1a7) return 0x3e;
    if(pc===0x1a8){assert.ok(keys.length);return keys.shift();}
  },true,true);
  ram[0xff88]=ram[0x2100]=1;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  seedDialogueStack(ram);
  ram.set([0xcb,0,0xc9],0xc0e9);
  ram.set([0x3e,0,0xc3],0xc0e4);
  ram.set(party.subarray(0xc200,0xc220),0xc200);
  ram[0xc302]=0xf0;
  ram[0xff9d]=5;
  ram[0xcff0]=ram[0xc219];
  seedMenuStack(ram,call);
  call(0x5bc6);
  assert.equal(keys.length,0);
  assert.deepEqual([...ram.slice(0xc217,0xc21b)],[0xf4,30,0xf3,29]);
  assert.deepEqual([ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c]+5,ram[0xc42d]+4],[0x61fe,32,34]);
}

test('Local SM83: monster meat grants a usable 30-use field cure',local,async()=>{
  const {ram,call,rom,reached}=await machine(13,[0x01dd,0x4349],true);
  const field=await machine(1,[0x5e6c,0x01b9,8,0x6647,0x5efe]);
  for(const [before,enemy,after,slot] of [[0,44,129,4],[0,59,144,5],[20,89,14,3]]){
    let drops=0;
    for(let seed=0;seed<256;seed++){
      ram.fill(0,0xc000,0xe000);
      // Restore the division stack and bank-call stubs normally installed at boot.
      ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      ram[0xff8b]=1;
      ram[0xc2a0]=0xe4;
      ram[0xc204]=ram[0xd00a]=before;
      ram[0xc205]=ram[0xd00b]=2;
      ram.fill(255,0xc20f,0xc21f);
      ram[0xd500]=1;
      ram[0xd50a]=enemy;
      ram[0xff8c]=0; // choose the first member in place of the prompt
      ram[0xc0a6]=seed;
      if(seed===6){
        const declined=await machine(13,[0x01dd,0x4349],true);
        declined.ram.set(ram);
        declined.ram[0xff8c]=255;
        declined.call(0x4292);
        assert.deepEqual(declined.reached,[{script:8},0x01dd,0x4349]);
        assert.deepEqual(declined.ram.slice(0xc200,0xc220),ram.slice(0xc200,0xc220));
      }
      reached.length=0;
      call(0x4292);
      if(!ram[0xd845]){
        assert.deepEqual(reached,[{script:8},0x4349]);
        assert.equal(ram[0xc204],before);
        assert.equal(ram[0xc20f+2*slot],255);
        continue;
      }
      drops++;
      assert.deepEqual(reached,[{script:8},0x01dd,{script:9},0x4349]);
      assert.equal(ram[0xcf10],enemy);
      assert.equal(ram[0xd846],1);
      assert.equal(ram[0xc204],after);
      if(after===129){
        assert.deepEqual([...ram.slice(0xc217,0xc21b)],[0xf4,30,0xf3,30]);
        if(drops===1) await useUnicornTeleport(ram,rom);
      }
      const item=0xc20f+2*slot;
      assert.deepEqual([ram[item],ram[item+1]],[0xf4,30]);
      assert.equal(ram[0xc207]+256*ram[0xc208],ram[0xc209]+256*ram[0xc20a]);

      const menu=field.ram;
      menu.fill(0,0xc000,0xe000);
      menu.set(rom.subarray(0xe6,0xef),0xc0e0);
      menu.set(ram.subarray(0xc200,0xc220),0xc200);
      menu[0xc2a0]=0xe4;
      menu[0xff9d]=slot;
      menu[0xcff0]=menu[item];
      menu[0xff8c]=1;
      menu[0xc226]=2;
      menu[0xc227]=100;
      field.reached.length=0;
      field.call(0x5bc6);
      assert.equal(menu[0xc226],0);
      assert.equal(menu[item+1],29);
    }
    assert.equal(drops,66);
  }
});

test('Local SM83: same form and declined meat preserve spent HP and uses through same-map battle return',local,async()=>{
  const snapshots=[];
  let party,reward,input,rebuild,rebuilds;
  const seen=new Set();
  const path=[];
  const {ram,rom,call,reached}=await machine(13,[0x4152],true,(pc,r,bank)=>{
    // Keep the event caller and bank trampoline, entering battle at victory.
    if(bank===13 && pc>=0x4000 && pc<=0x4002) return [0xc3,0x88,0x42][pc-0x4000];
    if(bank===1){
      if([0x6f6f,0x01ef,0xac,0x174,8,0x10,0x18].includes(pc)) return 0xc9;
      if(pc===0x01b9){
        path.push(pc);
        assert.ok(input.length);
        r[0xff8c]=input.shift();
        return 0xc9;
      }
    }
    if(bank===13 && pc===0x434e){
      party=r.slice(0xc200,0xc2a0);
      // Terrain unpacking reuses battle RAM, including the reward flags.
      reward=r.slice(0xd845,0xd848);
      // Run one full unpack per outcome for each enemy and input sequence.
      rebuild=!seen.has(reward[0]!==0);
      seen.add(reward[0]!==0);
    }
    if(pc===0x28fd && rebuild){
      assert.deepEqual(r.slice(0xd000,0xe000),tiles);
      rebuilds++;
    }
    if([0x28f4,0x1ec2,0x2fb1,0x2232,0x28fd,0x0f0d,0x0f14].includes(pc)) path.push(pc);
    if(bank===3 && pc===0xac) return 0xc9; // sprite transfer
    if((pc===0x2232 && !rebuild) || pc===0x28fd) return 0xc9; // map rebuild and display tail
    if([1,8,9].includes(bank) && pc>=0x4000 && pc<0x8000) return rom[(bank-1)*0x4000+pc];
    if(bank===13 && [0x4292,0x42b8,0x4349,0x434e,0x4359].includes(pc)){
      snapshots.push([pc,r[0xc204],r[0xc207]+256*r[0xc208],r[0xc210],r[0xc212]]);
    }
  });
  const map=commands(rom,0x5943);
  const tiles=drawTiles(map,new Uint8Array(32),rom);
  const spent=[111,7,4,2];
  // Accept, decline, or cancel member selection and then decline.
  for(const enemy of [80,81]) for(const choices of [[0,0],[255],[0,255,255]]){
    rebuilds=0;
    seen.clear();
    let drops=0;
    for(let seed=0;seed<256;seed++){
      ram.fill(0,0xc000,0xe000);
      ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      ram[0xff8b]=1;
      ram[0xc2a0]=0xe4;
      ram[0xc204]=111;
      ram[0xc205]=2;
      ram[0xc207]=ram[0xc209]=188;
      ram.fill(255,0xc20f,0xc21f);
      ram.set([140,30,181,15,228,254,230,254],0xc20f);
      call(0x405b);
      ram[0xd041]=7;
      ram[0xd014]=4;
      ram[0xd017]=2;
      ram[0xd500]=1;
      ram[0xd50a]=enemy;
      input=choices.slice();
      ram.set([map.offset&255,map.offset>>8,map.set],0xc44e);
      ram[0xc0a6]=seed;
      ram[0xc77a]=0xce; // scratch storage for 14FC / 1535
      snapshots.length=reached.length=path.length=0;
      call(0x0f04);
      const offered=reward[0]!==0;
      assert.deepEqual(path,[...(offered?choices.map(()=>0x01b9):[]),
        0x28f4,0x1ec2,0x2fb1,0x2232,0x28fd,0x0f0d,0x0f14]);
      assert.deepEqual(ram.slice(0xc200,0xc2a0),party);

      if(offered) drops++;
      const eaten=offered && choices.at(-1)===0;
      const changed=eaten && enemy===81;
      const result=changed?[96,392,30,15]:spent;
      assert.deepEqual(reached,[{script:8},
        ...(eaten?[{script:9}]:[]),{script:10},0x4152]);
      if(eaten) assert.equal(reward[2],changed?96:111);
      assert.equal(reward[1],Number(changed));
      assert.deepEqual(snapshots,[
        [0x4292,...spent],...(eaten?[[0x42b8,...spent]]:[]),
        [0x4349,...result],[0x434e,...result],[0x4359,...result]
      ]);
      assert.equal(ram[0xc209]+256*ram[0xc20a],changed?392:188);
      assert.deepEqual([ram[0xc20f],ram[0xc211]],changed?[128,129]:[140,181]);
    }
    assert.equal(drops,66);
    assert.equal(rebuilds,2);
  }
});

test('Local SM83: 06:FF restores the departure map but keeps current state 06',local,async()=>{
  const {rom,ram,call}=await machine(7);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const links=address=>{
    const map=maps.find(m=>m.address===address);
    const terrain=commands(rom,address);
    const cells=drawTiles(terrain,new Uint8Array(32),rom);
    return [...exits(map,cells),...attributeExits(map,cells,rom,terrain.set)];
  };
  function stand(address,x,y,direction){
    ram.set([address&255,address>>8],0xc2a5);
    ram.set([(x-5)&255,(y-4)&255,0x50,0x40],0xc42c);
    ram[0xc436]=direction;
  }
  function move({type,arg}){
    ram.set([arg,type],0xc442);
    call(0x1bf0);
    return ram[0xc2a5]+256*ram[0xc2a6];
  }
  let pairs=0;
  for(const [room,ids,count] of [[0x54bc,[0xdb,0xdc],6],[0x54c5,[0xdf,0xe0],6],[0x54ce,[0xe3],5]]){
    const back=links(room);
    assert.equal(back.length,count);
    assert.ok(back.every(l=>l.entry?.saved));
    const doors=[0x5463,0x547f,0x54a2].flatMap(address=>
      links(address).filter(l=>l.entry?.target===room).map(l=>({...l,address})));
    assert.deepEqual(doors.map(l=>l.entry.arg).sort((a,b)=>a-b),ids);
    for(const door of doors) for(const exit of back){
      pairs++;
      for(let direction=0;direction<4;direction++) for(let v=0;v<16;v++){
        ram.fill(0,0xc000,0xe000);
        stand(door.address,door.x,door.y,direction);
        ram[0xc2f9]=((15-v)<<4)|5;
        assert.equal(move(door.entry),room);
        const saved=ram.slice(0xc316,0xc31a);
        // Synthetic change while inside, including both sides of the 2/3 boundary.
        ram[0xc2f9]=(v<<4)|5;
        stand(room,exit.x,exit.y,0);
        assert.equal(move(exit.entry),door.address);
        assert.deepEqual(ram.slice(0xc316,0xc31a),saved);
        assert.deepEqual([ram[0xc42c],ram[0xc42d],ram[0xc436],ram[0xc2f9]],
          [(door.x-5)&255,(door.y+1-4)&255,direction^1,(v<<4)|5]);
      }
    }
  }
  assert.equal(pairs,29);
});

test('Local SM83: dialogue 44 compares FFB0 and skips exactly four bytes on mismatch',local,async()=>{
  const {rom,ram,call}=await machine(11);
  const handler=rom.readUInt16LE(0x13d7+2*0x44);
  assert.equal(handler,0x0c08);
  for(let value=0;value<256;value++){
    ram.set([0x3d,0x47],0xffa2); // operand of 0B:473C
    ram[0xffb0]=value;
    call(handler);
    assert.equal(ram[0xffa2]+256*ram[0xffa3],value===9?0x473e:0x4742);
  }
});

test('Local SM83: dialogue 47 maps FF8C or preserves both registers on FF',local,async()=>{
  const {rom,ram,call}=await machine(11,[0x14e3,8,0x18dc,0x1518]);
  const handler=rom.readUInt16LE(0x13d7+2*0x47);
  assert.equal(handler,0x0fc7);
  for(let index=0;index<=255;index++){
    ram[0xff8c]=index;
    ram[0xffb0]=0x41;
    ram[0xc31a]=0x42;
    call(handler);
    const value=rom[0x3faee+index];
    assert.deepEqual([ram[0xffb0],ram[0xc31a]],index===255?[0x41,0x42]:[value,value]);
  }
});

test('Local SM83: 40 clears only the addressed bit and 4C writes C354',local,async()=>{
  let bit;
  const {rom,ram,call}=await machine(11,[],false,a=>a===0x63e4 ? bit : undefined);
  ram.set([0xcb,0,0xc9],0xc0e9);
  const clear=rom.readUInt16LE(0x13d7+2*0x40);
  assert.equal(clear,0x0b74);
  for(bit=0;bit<256;bit++){
    for(const fill of [0xff,0]){
      ram.fill(fill,0xc31c,0xc33e);
      const expected=ram.slice(0xc31c,0xc33e);
      expected[1+(bit>>3)]&=~(1<<(bit&7));
      ram.set([0xe4,0x63],0xffa2);
      call(clear);
      assert.deepEqual(ram.slice(0xc31c,0xc33e),expected);
      assert.equal(ram[0xffa2]+256*ram[0xffa3],0x63e5);
    }
  }
  const set=rom.readUInt16LE(0x13d7+2*0x4c);
  assert.equal(set,0x0c34);
  ram.set([0x10,0x68],0xffa2);
  call(set);
  assert.equal(ram[0xc354],255);
  assert.equal(ram[0xffa2]+256*ram[0xffa3],0x6810);
});

test('Local SM83: dialogue 34 revisits party slots and restores the script cursor',local,async()=>{
  const slots=[];
  // Carry clear at 611C backs up, carry clear at 6157 retries the same slot.
  const results=[false,true,false,true,true,false,true,true,true,true,true];
  const {rom,ram,call}=await machine(11,[],false,(pc,r,bank)=>{
    if(pc===0x10 || pc===0x18) return 0xc9; // frame and display
    if(pc===0x1b5f){
      r.fill(0,0xffa0,0xffa4); // check restoration even if the callee clobbers the cursor
      return 0xc9;
    }
    if(bank!==1 || pc<0x4000 || pc>=0x8000) return;
    if([0x5f22,0x5e77,0x5eb4].includes(pc)) return 0xc9;
    if(pc===0x611c || pc===0x6157){
      slots.push([pc,r[0xc709]]);
      assert.ok(results.length);
      return results.shift()?0x37:0xaf;
    }
    if(pc===0x611d || pc===0x6158) return 0xc9;
    return rom[pc];
  });
  const handler=rom.readUInt16LE(0x13d7+2*0x34);
  assert.equal(handler,0x0f9f);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc77a]=0xce;
  ram.set([1,0,0x96,0x46],0xffa0);
  call(handler);
  assert.deepEqual(slots.map(([pc,id])=>(pc===0x611c?'select':'name')+id),
    ['select1','select1','name1','select1','name1','select2','name1','select2','name2','select3','name3']);
  assert.deepEqual([...ram.slice(0xffa0,0xffa4)],[1,0,0x96,0x46]);
  assert.equal(ram[0xff88],11);
});

test('Local SM83: 19 0B fills the first free slot or retries forced replacement',local,async()=>{
  for(const [bank,pc,id] of [[10,0x43be,0x1d],[11,0x49c5,0x78],[10,0x630f,0x79]]){
    const messages=[];
    let choice;
    const {rom,ram,call}=await machine(bank,[],false,(a,r)=>{
      if(a!==0x1b66) return;
      const [, ,d,e]=call.save().registers;
      messages.push((d<<8)|e);
      assert.ok(messages.length<=4);
      if(e===6) r[0xff8c]=messages.length===2 ? 255 : choice;
      return 0xc9;
    });
    const handler=rom.readUInt16LE(0x13d7+2*0x19);
    for(const full of [false,true]) for(choice=0;choice<16;choice++){
      messages.length=0;
      ram[0xc468]=0x70;
      ram.set([(pc+1)&255,pc>>8],0xffa2);
      ram.fill(0x55,0xc2b8,0xc2da);
      if(!full){
        ram[0xc2b9+choice*2]=255;
        ram[0xc2d7]=255;
      }
      const expected=ram.slice(0xc2b8,0xc2da);
      expected.set([id,rom[0x33e80+id]],1+choice*2);
      call(handler);
      assert.deepEqual(messages,full?[0x104,0x106,0x106,0x107]:[0x107]);
      assert.deepEqual(ram.slice(0xc2b8,0xc2da),expected);
      assert.equal(ram[0xc71d],id);
      assert.equal(ram[0xffa2]+256*ram[0xffa3],pc+3);
      assert.equal(ram[0xff88],bank);
    }
  }
});

async function menuMachine(startBank=11,stops=[]){
  const keys=[];
  const {rom,ram,call,reached}=await machine(startBank,stops,false,(a,r,bank)=>{
    // Skip VRAM transfer, frame waits, DMA and scrolling. Inject one key per poll.
    if([0xa4,0x10,0x18,0x1a9,0x1ad].includes(a)) return 0xc9;
    if(a===0x1a7) return 0x3e;
    if(a===0x1a8) { assert.ok(keys.length); return keys.shift(); }
    if(bank!==startBank && [1,11,13].includes(bank) && a>=0x4000 && a<0x8000)
      return rom[(bank-1)*0x4000+a];
  },true);
  return {rom,ram,call,keys,reached};
}

test('Local SM83: 47 menu and 44 comparison',local,async()=>{
  const {rom,ram,call,keys}=await menuMachine();
  for(const prior of [9,0x41]) for(let n=0;n<=18;n++){
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=11;
    ram.set([0,0xc6],0xc779);
    ram.set([1,11,0x38,0x47],0xffa0);
    ram[0xffb0]=prior;
    ram[0xc31a]=0x42;
    keys.push(...Array(n).fill(0x10),n===18?2:1);
    call(0x70c); // nested dialogue, including 47, 0D and 11
    const value=n===18?prior:rom[0x3faee+Math.min(n,16)];
    assert.equal(keys.length,0);
    assert.equal(ram[0xc7ca],17);
    assert.equal(ram[0xff8c],n===18?255:Math.min(n,16));
    assert.equal(ram[0xc31a],n===18?0x42:value);
    for(const pc of [0x473b,0x473c,value===9?0x473e:0x4742]){
      if(pc!==0x473b) call(0x70c);
      assert.equal(ram[0xffb0],value);
      assert.equal(ram[0xffa2]+256*ram[0xffa3],pc);
    }
  }
});

test('Local SM83: 16 choice and dialogue cursor',local,async()=>{
  const {rom,ram,call,keys}=await menuMachine();
  const window=rom.readUInt16LE(0x2f0a0+2*0x12);
  assert.equal(window,0x75be);
  assert.deepEqual([9,15].map(offset=>textRun(rom,11,window+offset).text),['はい','いいえ']);
  const A=1,B=2,down=16,up=32;
  for(const [input,result] of [
    [[A],0],[[down,A],1],[[down,down,A],0],[[down,up,A],0],[[up,A],1],
    [[B,A],0],[[down,B,A],1],[[B,down,A],1],[[B,B,A],0]
  ]){
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=11;
    ram.set([0,0xc6],0xc779);
    ram.set([1,11,0x3c,0x47],0xffa0);
    keys.push(...input);
    call(0xc19);
    assert.equal(keys.length,0);
    assert.equal(ram[0xc7ca],2);
    assert.equal(ram[0xff8c],result,input.join(','));
    assert.equal(ram[0xffa2]+256*ram[0xffa3],0x473c+4*result);
    assert.equal(ram[0xff88],11);
  }
});

test('Local SM83: 09 checks party before enemies and retries only on yes with state 0B clear',local,async()=>{
  let attempts,answer,prompts,restart;
  const results=[];
  const {ram,rom,call}=await machine(11,[],false,(pc,r,bank)=>{
    // Enter at the post-action-list check. Keep the bank switch and dialogue save/restore.
    if(bank===13 && pc===0x4000){
      assert.equal(r[0xc763],0);
      assert.ok(attempts.length);
      const [party,enemy]=attempts.shift();
      r.fill(0,0xd000,0xd800);
      if(party>=0) r[0xd001+party*256]=1;
      if(enemy>=0) r[0xd501+enemy*256]=1;
      r[0xd50a]=255;
      return 0xc3;
    }
    if(bank===13 && pc===0x4001) return 0x17;
    if(bank===13 && pc===0x4002) return 0x42;
    if(bank===13 && [0x4152,0x437e,0x1915].includes(pc)) return 0xc9;
    if(bank===13 && pc>=0x4000 && pc<0x8000) return rom[0x30000+pc];
    if(pc===0x20) return 0xc9;
    if(pc===0xf10) results.push([r[0xc763],r[0xd85e]]);
    if(pc===0x1490){ prompts++; return 0x3e; }
    if(pc===0x1491) return answer;
    if(pc===0x1492) return 0xc9;
    if(pc===0x200){ restart=true; return 0xc9; }
  });
  for(const [party,enemy] of [[-1,0],[-1,2],[-1,-1],[0,-1],[4,-1]])
    for(const state of [0,1,15]) for(const choice of [0,1]) for(const count of [0,254,255]){
      ram.fill(0,0xc000);
      ram[0xff88]=ram[0x2100]=11;
      ram.set([0,0xce],0xc779);
      ram[0xc2fb]=0xa0|state;
      ram[0xc2a1]=count;
      ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      ram[0xc763]=0xff;
      answer=choice;
      prompts=0;
      restart=false;
      results.length=0;
      const lost=party<0, retry=lost && !state && !choice;
      attempts=[[party,enemy]];
      if(retry) attempts.push([0,-1]);
      call(0xef7);
      assert.equal(ram[0xff88],11);
      assert.equal(attempts.length,0);
      assert.deepEqual(results,retry?[[1,1],[0,0]]:lost?[[1,1]]:[[0,0]]);
      assert.equal(prompts,Number(lost && !state));
      assert.equal(restart,lost && !retry);
      assert.equal(ram[0xc2a1],Math.min(255,count+Number(retry)));
    }
});

test('Local SM83: escape script 01 through dialogue 09',local,async()=>{
  const turn=new Error('continue turn');
  const {ram,rom,call}=await machine(11,[],false,(pc,r,bank)=>{
    if(bank===13 && pc>=0x4000 && pc<=0x4002) return [0xc3,0x20,0x41][pc-0x4000];
    if(bank===13 && pc===0x4164) throw turn;
    if(bank===13 && [0x1da,0x4152,0x1915].includes(pc)) return 0xc9;
    if(bank===13 && pc>=0x4000 && pc<0x8000) return rom[0x30000+pc];
    if(pc===0x20) return 0xc9;
  });
  const start=call.save();
  // Reach 4120 after setup, inject the menu result, retain the original script.
  for(const [flag,party,enemies,size=1] of [
    [0,[10,10,10,10,10],[30,0,0]],
    [0,[10,10,10,10,10],[30,0,0],3],
    [0,[10,10,10,10,10],[10,20,10],2],
    [0,[10,10,10,10,10],[10,20,20]],
    [0,[10,0,0,0,0],[30,0,0]],
    [0,[70,70,70,70,70],[100,100,100]],
    [32,[99,99,99,99,99],[1,0,0]]
  ]){
    for(let seed=0;seed<256;seed++){
      call.restore(start);
      ram.fill(0,0xc000);
      ram[0xff88]=ram[0x2100]=11;
      ram.set([0,0xce],0xc779);
      ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      ram[0xff8c]=255;
      ram[0xc0a6]=seed;
      ram[0xd844]=(seed&0xdf)|flag; // vary all other bits
      ram[0xc31a]=0x34;
      [...party,...enemies].forEach((value,i)=>{
        ram[0xd000+i*256]=i<5?1:size;
        ram[0xd001+i*256]=value ? ram[0xd000+i*256] : 0;
        ram[0xd00f+i*256]=value||77; // ignored for inactive slots
      });
      ram[0xc763]=255;
      let success=true;
      try{call(0xef7);}catch(e){if(e!==turn) throw e; success=false;}
      const index=(seed+Number(!flag))&255;
      assert.equal(ram[0xc0a6],index);
      const left=party.reduce((sum,n)=>sum+(n||100),0);
      const right=enemies.reduce((sum,n)=>sum+n,0)+rom[0x3c000+index]%51;
      if(!flag){
        assert.equal(ram[0xcf45]+256*ram[0xcf46],left);
        assert.equal(ram[0xcf47]+256*ram[0xcf48],right);
      }
      assert.equal(success,!flag && left>right);
      assert.equal(ram[0xd801],Number(success));
      assert.equal(ram[0xffb2],success?0x38:0);
      assert.equal(ram[0xd90c],success?3:2);
      assert.equal(ram[0xc763],0);
      if(success){
        assert.equal(ram[0xff88],11);
        assert.equal(ram[0xffb0],ram[0xc31a]);
      }else assert.equal(ram[0xd800],2);
    }
  }
});

test('Local SM83: battle party availability depends on status bit 4 and fifth member presence',local,async()=>{
  const {ram,rom,call}=await machine(13,[0x407f],false,pc=>pc===0x4074?rom[0x34074]:undefined);
  for(const order of [0xe4,0x1b]) for(const fifth of [0,1]) for(let status=0;status<256;status++){
    ram[0xc2a0]=order;
    ram[0xc2f6]=fifth<<4;
    for(let i=0;i<5;i++){
      ram[0xc206+i*32]=(status+i)&255;
      ram[0xc207+i*32]=status&1;
    }
    call(0x405b);
    for(let i=0;i<5;i++){
      const member=i===4?4:(order>>(2*i))&3;
      const active=(i!==4 || fifth) && !((status+member)&16);
      assert.equal(ram[0xd001+i*256],Number(active));
    }
  }
});

test('Local SM83: three enemy group counts initialize both battle counters',local,async()=>{
  const {ram,call}=await machine(13,[0x4038]);
  for(let n=0;n<256;n++){
    const counts=[n,(n+1)&255,255-n];
    counts.forEach((count,i)=>ram.set([count,i+1],0xcfe0+i*2));
    call(0x4010);
    const groups=counts.map((count,i)=>[count,i+1]).filter(([n])=>n);
    counts.forEach((_,i)=>{
      const [count,id]=groups[i]??[0];
      const page=0xd500+i*256;
      assert.equal(ram[page],count);
      assert.equal(ram[page+1],count);
      if(count) assert.equal(ram[page+10],id);
    });
  }
});

test('Local SM83: target damage updates remaining count and escape sums once per group',local,async()=>{
  // Synthetic script at 7FF0: call the original damage routine, then end.
  const wrapper=[5,0x4e,0x69,0x1f];
  const {ram,rom,call}=await machine(12,[0x20],false,pc=>wrapper[pc-0x7ff0]);
  function run(address){
    const state=call.save();
    state.registers.set([address>>8,address&255],2);
    call.restore(state);
    call(0x4000);
  }
  const word=a=>ram[a]+256*ram[a+1];
  for(let group=0;group<8;group++){
    const base=0xd000+group*256;
    const size=group<5?1:3;
    for(const hp of [1,10,256,999]){
      ram.fill(0,0xc000);
      ram[0xff88]=12;
      ram[0xff8b]=1;
      for(let i=0;i<8;i++){
        const page=0xd000+i*256;
        ram[page]=ram[page+1]=1;
        ram[page+15]=10;
      }
      ram[base]=ram[base+1]=size;
      for(let i=0;i<size;i++) ram.set([2,hp&255,hp>>8],base+0x40+i*8);
      for(const slot of size===1?[0]:[1,0,2]){
        const target=base+0x40+slot*8;
        for(const damage of [hp-1,slot===0?1:2]){
          const remaining=ram[base+1];
          const before=word(target+1);
          const lethal=damage>=before;
          ram[0xcf15]=group;
          ram[0xcf16]=slot;
          ram.set([damage&255,damage>>8],0xcf74);
          run(0x7ff0);
          assert.equal(word(target+1),Math.max(0,before-damage));
          assert.equal(ram[target],lethal?0x82:2);
          assert.equal(ram[0xcf76],Number(lethal));
          assert.equal(ram[base],size);
          assert.equal(ram[base+1],remaining-Number(lethal));
          const empty=ram[base+1]===0;
          run(0x4773);
          assert.equal(word(0xcf45),group<5 && empty?140:50);
          assert.equal(word(0xcf47),(group>=5 && empty?20:30)+rom[0x3c000+ram[0xc0a6]]%51);
        }
      }
      assert.equal(ram[base+1],0);
    }
  }
});

test('Local SM83: 09 fixed encounter flags reach both D844 and CFEA',local,async()=>{
  const {ram,rom,call}=await machine(13,[0x2b53]);
  let blocked=0;
  for(let id=0;id<255;id++){
    const flags=rom[0x36c73+5*(id&127)+(id>>7)];
    ram[0xcfea]=ram[0xd844]=flags^255;
    const state=call.save();
    state.registers[1]=id;
    call.restore(state);
    call(0x2b14);
    assert.equal(ram[0xcfea],flags);
    assert.equal(ram[0xd844],flags);
    if(flags&32) blocked++;
  }
  assert.equal(blocked,61);
});

test('Local SM83: single ally action checks remaining count after target selection',local,async()=>{
  const menu=await menuMachine(1,[0x6b4d]);
  for(const target of [0,1,2,3,255]){
    const {ram,keys,call}=menu;
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=1;
    ram[0xff8b]=1;
    ram[0xc2a0]=0xe4;
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set([0,0xc6],0xc779);
    for(let i=0;i<5;i++){
      ram.fill(255,0xc200+i*32,0xc205+i*32);
      ram.set([1,1],0xd000+i*256);
    }
    ram[0xd045]=9;
    ram[0xd101]=0;
    ram[0xd140]=0x80;
    keys.push(...Array(target===255?1:target).fill(0x10),target===255?2:1);
    const state=call.save();
    state.registers[1]=0;
    call.restore(state);
    call(0x6bed);
    assert.equal(keys.length,0);
    assert.equal(ram[0xc7ca],4);
    assert.equal(ram[0xff8c],target);
    assert.equal(ram[0xd045],target===255?9:target);
  }
  let cure;
  const {ram,call}=await machine(12,[0x20],false,pc=>{
    if(pc===0x5947) cure=true;
  });
  for(const id of [0x1d,0x1e,0x24,0x41,0x42,0x99,0xf4]){
    for(const status of [2,0x10,0x80]) for(const count of [0,1]){
      ram.fill(0,0xc000);
      ram[0xff88]=12;
      ram[0xff8b]=1;
      ram.set([id,0,1,0],0xd043);
      ram.set([id,0,5],0xd012);
      ram[0xd000]=ram[0xd001]=ram[0xd100]=1;
      ram[0xd101]=count;
      ram[0xd140]=status;
      ram[0xd50a]=255;
      cure=false;
      const state=call.save();
      state.registers.set([0x52,0x32],2);
      call.restore(state);
      call(0x4000);
      assert.equal(ram[0xcf13],count?id:255);
      assert.equal(ram[0xd101],count);
      assert.equal(cure,!!count && (id===0x42 || id===0xf4));
      if(!count) assert.deepEqual([...ram.slice(0xd140,0xd143)],[status,0,0]);
      if(count && id===0xf4 && status===2) assert.equal(ram[0xd140],0);
    }
  }
});

test('Local SM83: battle exit repairs zero HP before next party count initialization',local,async()=>{
  const {ram,call}=await machine(13);
  for(const hp of [0,1,256]) for(let status=0;status<256;status++){
    ram.fill(0,0xc000,0xe000);
    ram[0xc2a0]=0xe4;
    ram.set([status,hp&255,hp>>8],0xd140);
    call(0x437e);
    const after=!hp || (status&128)?1:hp;
    assert.deepEqual([...ram.slice(0xc226,0xc229)],[status&0x70,after&255,after>>8]);
    assert.equal(ram[0xd101],0);
    call(0x405b);
    assert.equal(ram[0xd101],Number(!(status&16)));
  }
});

test('Local SM83: party healing skips both empty slots and defeated individuals',local,async()=>{
  const {ram,call}=await machine(12,[0x20]);
  for(const id of [0x2f,0xa9]) for(const count of [0,1]) for(const status of [0,128]) for(const hp of [0,1]){
    ram.fill(0,0xc000);
    ram[0xff88]=12;
    ram[0xff8b]=1;
    ram.set([id,0,8,0],0xd043);
    ram.set([id,0,5],0xd012);
    ram[0xd50a]=255;
    for(const base of [0xd000,0xd100,0xd200]){
      ram.set([1,1],base);
      ram.set([100,0,20,20,20,20],base+12);
      ram[base+0x41]=1;
    }
    ram[0xd101]=count;
    ram[0xd140]=status;
    ram[0xd141]=hp;
    const state=call.save();
    state.registers.set([0x52,0x32],2);
    call.restore(state);
    call(0x4000);
    assert.equal(ram[0xcf13],id);
    assert.equal(ram[0xd041],100);
    assert.equal(ram[0xd241],100);
    assert.equal(ram[0xd101],count);
    assert.deepEqual([...ram.slice(0xd140,0xd143)],[status,count && !status?100:hp,0]);
  }
});

test('Local SM83: action 7C restores party counts from initial slots and clears defeated status',local,async()=>{
  const slots=[];
  let enemyBeforeReturn;
  const {ram,rom,call}=await machine(12,[0x20],false,(pc,r)=>{
    if(pc===0x62a7) slots.push(r[0xcf15]);
    if(pc===0x52cf) enemyBeforeReturn=r[0xd541];
  });
  const actions=Array.from({length:256},(_,id)=>id);
  assert.deepEqual(actions.filter(id=>rom[0x32f83+id*8]===11),[0x7c]);
  for(const enemy of [0,255]) for(const fifth of [0,1]) for(let flag=0;flag<256;flag++){
    ram.fill(0,0xc000);
    ram[0xff88]=12;
    ram[0xff8b]=1;
    for(let i=0;i<5;i++){
      const base=0xd000+256*i;
      ram.set([i===4?fifth:1,Number(i===0)],base);
      ram.set([100+i,i],base+12);
      ram.set([i===0?0:flag,i===0?50:0,0],base+64);
    }
    ram.set([1,1],0xd500);
    ram[0xd50a]=enemy;
    ram[0xd50c]=77;
    ram[0xd541]=33;
    ram.set([0x7c,0,8,0],0xd043);
    ram.set([0x7c,0,5],0xd012);
    slots.length=0;
    enemyBeforeReturn=undefined;
    const state=call.save();
    state.registers.set([0x52,0x32],2);
    call.restore(state);
    call(0x4000);
    assert.deepEqual(slots,[0,1,2,3,4]);
    for(let i=0;i<5;i++){
      const base=0xd000+256*i;
      assert.equal(ram[base+1],i===4?fifth:1);
      assert.deepEqual([...ram.slice(base+64,base+67)],[0,100+i,i]);
    }
    assert.equal(enemyBeforeReturn,33);
    assert.equal(ram[0xd541],enemy===255?77:33);
  }
});

test('Local SM83: revival before a queued action preserves it, but skipped turns are not replayed',local,async()=>{
  const log=[],wrapper=[5,0x4e,0x69,0x1f];
  const {ram,call,reached}=await machine(13,[0x01e3,0x4217],true,(pc,r,bank)=>{
    if(bank===12) return wrapper[pc-0x7ff0];
    if(bank===13 && pc===0x41bd) log.push([r[0xd802],r[0xd90c]]);
  });
  for(let member=0;member<5;member++) for(const id of [0x1d,0xf4]) for(const reviveFirst of [true,false]){
    const caster=member===0?1:0;
    const actor=0xd000+256*member;
    const healer=0xd000+256*caster;
    ram.fill(0,0xc000,0xe000);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff8b]=1;
    for(let base=0xd000;base<=0xd500;base+=256){
      ram[base]=ram[base+1]=1;
      ram[base+12]=100;
      ram[base+65]=50;
    }
    // Fix the order before applying lethal damage, without rerunning turn setup.
    const order=reviveFirst?[caster,member]:[member,caster];
    ram.set([0,order[0],0,order[1],255],0xd803);
    ram.set([0x7c,0,8,0],healer+0x43);
    ram.set([0x7c,0,5],healer+0x12);
    const action=[id,0,member,0];
    ram.set(action,actor+0x43);
    ram.set([id,0,5],actor+0x12);
    ram[0x2100]=ram[0xff88]=12;
    ram[0xcf15]=member;
    ram[0xcf74]=50;
    const state=call.save();
    state.registers.set([0x7f,0xf0],2);
    call.restore(state);
    call(0x4000);
    assert.equal(ram[actor+1],0);
    assert.deepEqual([...ram.slice(actor+0x40,actor+0x47)],[128,0,0,...action]);
    ram[0x2100]=ram[0xff88]=13;
    log.length=reached.length=0;
    call(0x417b);
    assert.equal(reached.at(-1),0x4217);
    assert.equal(ram[0xd802],2);
    assert.equal(ram[actor+1],1);
    assert.deepEqual([...ram.slice(actor+0x40,actor+0x43)],[0,100,0]);
    assert.deepEqual(log,reviveFirst?[[0,0x36],[1,id===0x1d?0x2a:0x29]]:[[1,0x36]]);
    assert.equal(ram[0xd84d+2*member],reviveFirst?id:0);
    assert.equal(ram[actor+0x14],reviveFirst?4:5);
    assert.equal(ram[actor+0x43],id);
    call(0x4579);
    assert.deepEqual([...ram.slice(actor+0x43,actor+0x45)],[255,0]);
  }
});

test('Local SM83: 7C selects all allies and spends its single use even without casualties',local,async()=>{
  const menu=await menuMachine(1,[0x6b81]);
  const {rom,ram,call,reached}=await machine(13,[0x01e3,0x4217],true);
  const uses=rom[0x33e80+0x7c];
  assert.equal(uses,1);
  assert.equal(rom[0x32f80+8*0x7c],0x11);
  for(let type=0;type<4;type++) for(let slot=0;slot<8;slot++) for(const scenario of ['healthy','fallen','interrupted']){
    const interrupted=scenario==='interrupted';
    ram.fill(0,0xc000,0xe000);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    ram[0xff8b]=1;
    ram[0xc2a0]=0xe4;
    ram[0xc205]=type;
    ram.fill(255,0xc20f,0xc21f);
    const item=0xc20f+2*slot;
    ram.set([0x7c,uses],item);
    for(let i=0;i<5;i++) ram.set([100,0,100,0],0xc207+32*i);
    call(0x405b);
    ram[0xd500]=ram[0xd501]=1;
    if(scenario==='fallen'){
      ram[0xd101]=0;
      ram.set([128,0,0],0xd140);
    }
    // Supply only the equipment cursor keys. The menu builds the entire action.
    menu.ram.set(ram.subarray(0xc000,0xe000),0xc000);
    menu.ram[0xff8b]=1;
    menu.ram.set([0xcb,0,0xc9],0xc0e9);
    menu.ram.set([0,0xc6],0xc779);
    menu.keys.push(...Array(slot).fill(0x10),1);
    menu.call(0x6b53);
    assert.equal(menu.keys.length,0);
    assert.deepEqual([...menu.ram.slice(0xd043,0xd047)],[0x7c,0,8,slot]);
    const count=0xd014+3*slot;
    assert.equal(menu.ram[count],1);
    ram.set(menu.ram.subarray(0xd043,0xd047),0xd043);
    ram.set([0,0,255],0xd803);
    if(interrupted){
      ram[0xd001]=0;
      ram.set([128,0,0],0xd040);
    }
    reached.length=0;
    call(0x417b);
    assert.equal(reached.at(-1),0x4217);
    assert.equal(ram[0xd90c],interrupted?0:0x36);
    assert.equal(ram[0xd101],1);
    assert.equal(ram[0xd141],100);
    assert.equal(ram[count],interrupted?1:0);
    if(!interrupted){
      menu.ram.set(ram.subarray(0xd000,0xd100),0xd000);
      menu.call(0x6b53);
      assert.deepEqual(menu.reached.splice(0),[0x6b81]);
    }
    call(0x437e);
    assert.deepEqual([...ram.slice(item,item+2)],interrupted?[0x7c,1]:type<2?[255,255]:[0x7c,0]);
  }
});

test('Local SM83: equipment confirmation for joined companions and type 02 abilities',local,async()=>{
  const {rom,ram,call}=await machine(1,[],false,(a,r,bank,source)=>{
    if(bank===13&&a>=0x4000&&a<0x8000)return source[12*0x4000+a];
  });
  const files=new Map([['banks/0C.bin',rom.subarray(12*0x4000,13*0x4000)]]);
  const {openingEquipmentChange}=await import('../docs/reference/talk.mjs');
  const counts={};
  const exceptions=[];
  let added=0;
  function confirm(member,slot,choice){
    ram[0xc350]=slot;
    ram[0xc34e]=choice;
    const work=ram.subarray(0xc000,0xe000);
    const expected=work.slice();
    const result=openingEquipmentChange(files,{mode:'inventory',sourceSlot:slot},work,member,choice);
    for(const {at,bytes} of result.writes)expected.set(bytes,at);
    ram[0xffb2]=0;
    call(0x5685);
    const label=[member,work[member+4],slot,choice].join('/');
    assert.equal(ram[0xffb2]!==0x13,result.accepted,label);
    assert.deepEqual(work.slice(0x200,0x2d9),expected.slice(0x200,0x2d9),label);
    return result.accepted;
  }
  for(let id=0;id<=0xeb;id++){
    const fifth=id>0xe0,member=fifth?0x280:0x200;
    if(!fifth&&rom[0x36f80+10*id]>>4!==2)continue;
    ram.fill(0,0xc200,0xc400);
    ram.fill(255,0xc000+member+15,0xc000+member+31);
    ram[0xc2a0]=0xe4;
    if(fifth){
      ram[0xc2f6]=(id-0xe0)<<4;
      call(0x0f48);
    }else{
      const cpu=call.save();
      cpu.registers[7]=id;
      call.restore(cpu);
      call(0x055d);
    }
    assert.equal(ram[0xc000+member+4],id);
    const initial=ram.slice(0xc200,0xc300);
    for(let slot=0;slot<8;slot++)for(const choice of [0,16,1]){
      ram.set(initial,0xc200);
      ram.set([255,255,1,43],0xc2b9);
      const old=ram[0xc000+member+15+2*slot];
      const accepted=confirm(member,slot,choice);
      if(fifth&&choice===1&&accepted){
        added++;
        assert.equal(old,255);
        assert.equal(confirm(member,slot,0),false);
      }
      if(choice!==0)continue;
      if(!fifth&&old!==255&&accepted)exceptions.push([id,slot+1,old]);
      const key=fifth?'companion':'type02';
      const group=key+(old===255?'Empty':accepted?'Removed':'Locked');
      counts[group]=(counts[group]||0)+1;
    }
  }
  assert.equal(added,27);
  assert.deepEqual(counts,{companionEmpty:39,companionLocked:49,type02Empty:506,type02Removed:6,type02Locked:1024});
  assert.deepEqual(exceptions,[[0x1b,2,0x9e],[0x1c,5,0x9e],[0x1d,5,0x9e],
    [0x9d,4,0],[0xdf,3,0x58],[0xdf,6,0x59]]);
});

test('Local SM83: Goddess joins with one Heart in slot 3 and cannot trade it',local,async()=>{
  const {rom,ram,call}=await machine(1,[],false,(a,r,bank)=>{
    if([10,13].includes(bank) && a>=0x4000 && a<0x8000) return rom[(bank-1)*0x4000+a];
  });
  // Follow the nested event via the viewer, then run the two state-changing handlers.
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {steps}=dialogue(rom,{bank:10,pc:0x728a},new Uint8Array(32));
  assert.deepEqual(steps.slice(0,5).map(s=>[s.bank,s.pc,s.op]),[
    [10,0x728a,0x14],[10,0x728d,0x10],[10,0x728e,0x19],[11,0x47cb,0x14],[11,0x47ce,0x38]
  ]);
  const join=steps[4];
  assert.equal(join.member,0xeb);
  assert.equal(textRun(rom,15,join.nameAddress,4).text.trim(),'めがみ');
  ram[0xff88]=ram[0x2100]=10;
  ram.set([0x8b,0x72],0xffa2);
  call(rom.readUInt16LE(0x13d7+2*0x14));
  assert.equal(ram[0xc2f6]>>4,11);
  call(rom.readUInt16LE(0x13d7+2*0x38));
  assert.equal(ram[0xc709],4);
  assert.deepEqual(ram.slice(0xc280,0xc284),Uint8Array.from(rom.subarray(0x3e63c,0x3e640)));
  assert.deepEqual([...ram.slice(0xc284,0xc286)],[join.member,2]);
  assert.deepEqual([...ram.slice(0xc293,0xc295)],[0x7c,1]);
  ram[0xff88]=ram[0x2100]=1;
  ram[0xc350]=2;
  for(const bag of [[255,255],[0,10]]){
    ram[0xffb2]=0; ram.set(bag,0xc2b9);
    call(0x5685);
    assert.equal(ram[0xffb2],0x13);
    assert.deepEqual([...ram.slice(0xc293,0xc295)],[0x7c,1]);
    assert.deepEqual([...ram.slice(0xc2b9,0xc2bb)],bag);
  }
});

test('Local SM83: synthetic Heart in bag follows ordinary equipment rules',local,async()=>{
  for(const type of [0,1,2,3]){
    const requests=[];
    const {ram,call}=await machine(1,[],false,pc=>{
      if(pc===0x5f01 || pc===0x5f0a)requests.push(pc);
    });
    ram[0xc205]=type;
    ram.set([244,1,244,1,80,80,80,80],0xc207);
    ram.fill(255,0xc20f,0xc21f);
    ram.set([0x7c,1],0xc2b9);
    call(0x5685);
    assert.deepEqual(requests,[type===2?0x5f01:0x5f0a]);
    assert.equal(ram[0xffb2],type===2?0x13:0x37);
    assert.deepEqual([...ram.slice(0xc20f,0xc211)],type===2?[255,255]:[0x7c,type===3?0:1]);
    assert.deepEqual([...ram.slice(0xc2b9,0xc2bb)],type===2?[0x7c,1]:[255,255]);
  }
});

test('Local SM83: Goddess Heart availability across battle exits and reinitialization',local,async()=>{
  const menu=await menuMachine(1,[0x6b9f]);
  for(const exit of [0x4146,0x4288]) for(const use of [true,false]){
    let rebuilt=false;
    const {rom,ram,call}=await machine(13,[0x01e3,0x4217,0x4152],true,(pc,r,bank)=>{
      if(bank===3 && pc===0xac) return 0xc9; // sprite transfer
      if(pc===0x28fd){
        assert.deepEqual(r.slice(0xd000,0xe000),tiles);
        rebuilt=true;
        return 0xc9; // display tail
      }
      if([1,8,9].includes(bank) && pc>=0x4000 && pc<0x8000) return rom[(bank-1)*0x4000+pc];
    });
    const map=commands(rom,0x5943);
    const tiles=drawTiles(map,new Uint8Array(32),rom);
    ram.set([map.offset&255,map.offset>>8,map.set],0xc44e);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xc2f6]=0xb0;
    ram[0xc2a0]=0xe4;
    for(let i=0;i<4;i++) ram.set([100,0,100,0],0xc207+32*i);
    call(0x0f48);
    ram[0xc0e4]=0x3e;
    ram[0xc0e6]=0xc3;
    function enter(){
      ram.fill(0,0xd000,0xe000);
      ram[0xff8b]=1;
      call(0x405b);
      assert.equal(ram[0xd401],1);
      assert.deepEqual([...ram.slice(0xd418,0xd41a)],[0x7c,0]);
      return ram[0xd41a];
    }
    function select(available){
      menu.ram.set(ram.subarray(0xc000,0xe000),0xc000);
      menu.ram[0xff8b]=1;
      menu.ram[0xc709]=4;
      menu.ram.set([0xcb,0,0xc9],0xc0e9);
      menu.ram.set([0,0xc6],0xc779);
      menu.ram.fill(255,0xd443,0xd447);
      menu.ram[0xff9f]=0;
      menu.ram[0xff8c]=2;
      menu.reached.length=0;
      menu.call(0x6bac);
      const action=menu.ram.slice(0xd443,0xd447);
      assert.deepEqual([...action],available?[0x7c,0,8,2]:[255,255,255,255]);
      assert.deepEqual(menu.reached,available?[]:[0x6b9f]);
      assert.equal(menu.ram[0xff9f],available?0:0x13);
      return action;
    }
    assert.equal(enter(),1);
    if(use){
      ram.set(select(true),0xd443);
      ram[0xd500]=ram[0xd501]=1;
      ram.set([0,4,255],0xd803);
      call(0x417b);
      assert.equal(ram[0xd90c],0x36);
      assert.equal(ram[0xd41a],0);
    }
    assert.equal(ram[0xc294],1);
    ram[0xd50a]=255; // skip reward selection on the victory path
    call(exit);
    assert.ok(rebuilt);
    assert.deepEqual([...ram.slice(0xc293,0xc295)],[0x7c,Number(!use)]);
    assert.equal(enter(),Number(!use));
    select(!use);
    ram[0xff8b]=0;
    call(0x0f48);
    assert.equal(enter(),1);
    select(true);
  }
});

// Run the fee calculation, payment and recovery. Skip drawing and input polling.
async function innMachine(){
  let choice;
  const {rom,ram,call,reached}=await machine(1,[0x62e6,0x62fb],false,(pc,r,bank)=>{
    if((bank===11 || bank===13) && pc>=0x4000 && pc<0x8000) return rom[(bank-1)*0x4000+pc];
    if([0x10,8,0x5e77,0x5e0d,0x5e65,0x1b9].includes(pc)){
      if(pc===0x1b9) r[0xff8c]=choice;
      return 0xc9;
    }
  });
  return {rom,ram,call,reached,answer(value){ choice=value; }};
}

test('Local SM83: inn Teleport recovery by type, form, slot and remaining uses',local,async()=>{
  const {rom,ram,call,answer,reached}=await innMachine();
  const full=rom[0x33e80+0xf3];
  assert.equal(full,30);
  assert.equal(rom[0x32f82+8*0xf3]&128,0);
  const base=call.save();
  function stay(type,form,slots,input=0){
    call.restore(base);
    ram.fill(0,0xc000,0xe000);
    ram[0xc2a0]=0xe4;
    ram.set([form,type],0xc224);
    ram.fill(255,0xc22f,0xc23f);
    slots.forEach(([id,count],i)=>ram.set([id,count],0xc22f+2*i));
    ram[0xc240]=0xab;
    answer(input);
    reached.length=0;
    call(0x5012);
    assert.deepEqual(reached,[input===0?0x62e6:0x62fb]);
    assert.equal(ram[0xc745]+256*ram[0xc746],0);
    return slots.map((_,i)=>[ram[0xc22f+2*i],ram[0xc230+2*i]]);
  }
  for(const form of [0x35,5]){
    const native=enemyRecord(rom,form).abilities;
    assert.equal(native.includes(0xf3),form===0x35);
    const rest=native.filter(id=>id!==0xf3);
    for(const type of [0,1,2,3])for(let slot=0;slot<8;slot++){
      for(let count=0;count<256;count++)for(const input of [0,1]){
        const slots=Array.from({length:7},(_,i)=>[rest[i]??255,255]);
        slots.splice(slot,0,[0xf3,count]);
        const target=[count,full,form===0x35?full:count,full>>1][type];
        assert.deepEqual(stay(type,form,slots,input)[slot],[0xf3,input?count:target],
          JSON.stringify({type,form,slot,count,input}));
        assert.equal(ram[0xc240],0xab);
      }
    }
  }
  const slots=enemyRecord(rom,0x35).abilities.map(id=>[id,1]);
  slots.push([0xf3,2]);
  const duplicate=stay(2,0x35,slots);
  assert.deepEqual([duplicate[5],duplicate[7]],[[0xf3,30],[0xf3,2]]);
  assert.equal(ram[0xc240],0xab);
  // Deliberately omit one native ability to check the search boundary.
  slots[5]=slots[7]=[255,255];
  stay(2,0x35,slots);
  assert.equal(ram[0xc240],30);
});

test('Local SM83: inn payment, party presence and status gate Goddess Heart recovery',local,async()=>{
  const {ram,call,reached,answer}=await innMachine();
  for(const present of [true,false]) for(let status=0;status<256;status++){
    const eligible=present && !(status&0x90);
    const fee=10+(eligible?300:0);
    for(const [input,funds,paid] of [[0,fee,true],[0,fee-1,false],[1,fee,false],[255,fee,false]]){
      answer(input);
      ram.fill(0,0xc000,0xe000);
      ram[0xc2a0]=0xe4;
      ram[0xc2f6]=0xb0;
      call(0x0f48);
      if(!present) ram[0xc2f6]=0;
      ram.set([90,0,100,0],0xc207);
      ram[0xc286]=status;
      ram.set([699&255,699>>8],0xc287);
      ram[0xc294]=0;
      ram.set([funds&255,funds>>8,0],0xc2a2);
      reached.length=0;
      ram[0xffb2]=0;
      call(0x5012);
      assert.equal(ram[0xffb2],paid?0x33:input===1?0x37:input===255?0:0x13);
      assert.equal(ram[0xc745]+256*ram[0xc746],fee);
      assert.deepEqual(reached,[paid?0x62e6:0x62fb]);
      assert.equal(ram[0xc2a2]+256*ram[0xc2a3],paid?0:funds);
      assert.equal(ram[0xc207],paid?100:90);
      assert.equal(ram[0xc287]+256*ram[0xc288],paid && eligible?999:699);
      assert.deepEqual([...ram.slice(0xc293,0xc295)],[0x7c,Number(paid && eligible)]);
    }
  }
});

test('Local SM83: full HP recovery at zero cost and dialogue 3E restore native Goddess abilities',local,async()=>{
  const {rom,ram,call,answer}=await innMachine();
  answer(0);
  for(const entry of [0x5012,rom.readUInt16LE(0x13d7+2*0x3e)]){
    ram.fill(0,0xc000,0xe000);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xc2a0]=0xe4;
    ram[0xc2f6]=0xb0;
    for(let i=0;i<4;i++) ram.set([100,0,100,0],0xc207+32*i);
    call(0x0f48);
    const initial=ram.slice(0xc28f,0xc29f);
    for(let slot=0;slot<8;slot++) ram[0xc290+2*slot]=0;
    call(entry);
    assert.deepEqual(ram.slice(0xc28f,0xc29f),initial);
    assert.equal(ram[0xc745]+256*ram[0xc746],0);
  }
});

test('Local SM83: 0B:6810 excludes the fifth member from 0B:6886 recovery',local,async()=>{
  const {rom,ram,call}=await innMachine();
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc2a0]=0xe4;
  ram[0xc2f6]=0xb0;
  call(0x0f48);
  assert.equal(ram[0xc293],0x7c);
  ram[0xc294]=0;
  ram.set([90,0,100,0],0xc207);
  // Isolate the state write and recovery, without emulating the intervening battle.
  for(const pc of [0x6810,0x6886]){
    ram[0xff88]=ram[0x2100]=11;
    ram.set([(pc+1)&255,pc>>8],0xffa2);
    const op=rom[10*0x4000+pc];
    call(rom.readUInt16LE(0x13d7+2*op));
    assert.equal(ram[0xc2f6]>>4,0);
  }
  assert.equal(ram[0xc207],100);
  assert.equal(ram[0xc294],0);
});

test('Local SM83: type 04 event FF dispatches to the inn, other IDs index shops',local,async()=>{
  const {rom,ram,call}=await machine(1,[],false,(pc,r,bank)=>{
    if(pc===0x0e75 || pc===0x14ee) return 0xc9; // DE is saved across these calls
    if(bank===1 && pc===0x628a) throw new Error('inn entry');
    if(bank===1 && pc===0x647f) throw new Error('shop entry');
  });
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>
    m.rows.filter(r=>r.type===4).map(r=>({...r,map:m.address})));
  assert.deepEqual(rows.filter(r=>r.event===255).map(r=>[r.map,r.number]),[
    [0x4940,5],[0x4940,6],[0x56cb,14],[0x576d,8],[0x576d,9],[0x5d90,4]
  ]);
  const initial=call.save();
  for(const event of new Set(rows.map(r=>r.event))){
    call.restore(initial);
    ram[0xc442]=event;
    ram[0xc443]=4;
    assert.throws(()=>call(0x3924),event===255?/inn entry/:/shop entry/);
  }
});

test('Local SM83: travel items in the 24 shop inventories',local,async()=>{
  const {rom,ram,call}=await machine(1,[],false,(pc,r,bank)=>{
    if(pc===0x0e75 || pc===0x14ee) return 0xc9;
    if(bank===1 && pc===0x64ad) throw new Error('stock ready');
  });
  const shops=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>
    m.rows.filter(r=>r.type===4 && r.event!==255).map(r=>({id:r.event,map:m.address})));
  const ids=new Set(shops.map(s=>s.id));
  assert.equal(ids.size,24);
  const initial=call.save(),matches=[];
  for(const id of ids){
    call.restore(initial);
    ram.fill(0,0xc71d,0xc72d);
    ram[0xc442]=id;
    ram[0xc443]=4;
    assert.throws(()=>call(0x3924),/stock ready/);
    for(let i=0;i<8;i++){
      const item=ram[0xc71d+2*i];
      assert.equal(item,rom[0x3f9e0+8*id+i]);
      assert.equal(ram[0xc71e+2*i],rom[0x33e80+item]);
      if(item===0x77 || item===0xf3) matches.push([id,i,item]);
    }
  }
  assert.deepEqual(matches,[[0x14,7,0x77]]);
  const vendors=shops.filter(s=>s.id===0x14);
  assert.deepEqual([vendors.length,new Set(vendors.map(s=>s.map)).size],[16,14]);
});

function fieldMachine(){
  return machine(7,[],false,pc=>{
    // Skip scrolling graphics and display updates on both axes.
    if([0x2104,0x2155,0x212c,0x2178,0x1fab].includes(pc)) return 0xc9;
  });
}

test('Local SM83: 07:6097 corridor changes direction with state 0F at three speeds',local,async()=>{
  const {rom,ram,call}=await fieldMachine();
  const terrain=commands(rom,0x6097);
  const state=new Uint8Array(32);
  state[0]=11;
  state[13]=4;
  const speeds=new Map([[0x84,2],[0x88,4],[0x8c,8]]);
  for(let n=0;n<16;n++){
    state[15]=n;
    const direction=n<5?1:0, delta=direction?-1:1;
    const cells=drawTiles(terrain,state,rom);
    const base=0x1f000+terrain.set*32;
    ram.set(rom.subarray(base,base+32),0xc520);
    const counts=new Map();
    for(let y=7;y<=57;y++){
      ram.set(cells,0xd000);
      ram.set([32,y,0,0],0xc42c);
      ram[0xc43d]=ram[0xc43c]=0;
      ram[0xc442]=ram[0xc443]=255;
      const pos=0xd000+64*y+32;
      ram[pos]|=128;
      const attr=ram[0xc520+(ram[pos]&31)];
      assert.equal(attr&3,direction);
      const speed=attr&0xfc;
      counts.set(speed,(counts.get(speed)??0)+1);
      call(0x27d2);
      assert.deepEqual([...ram.slice(0xc442,0xc444)],[direction,0xf0]);
      assert.equal(ram[0xc43e],speeds.get(speed));
      call(0x391d);
      assert.deepEqual([...ram.slice(0xc42c,0xc42e)],[32,y+delta]);
      assert.equal(ram[pos]&128,0);
      assert.equal(ram[pos+64*delta]&128,128);
    }
    assert.deepEqual([...counts],[[0x84,4],[0x88,8],[0x8c,39]]);
  }
});

test('Local SM83: compare forced movement preview for all attributes 80–BF',local,async()=>{
  const {rom,ram,call}=await fieldMachine();
  const map={tileCount:0}, cells=new Uint8Array(4096), pos=32*64+32;
  const previewRom=rom.slice();
  for(let attr=0x80;attr<0xc0;attr++){
    ram.fill(0,0xc400,0xe000);
    ram[0xc520]=previewRom[0x1f000]=attr;
    const {forced}=inspectCell(map,cells,previewRom,0,[],32,32);
    ram[0xc42c]=ram[0xc42d]=32;
    ram[0xd000+pos]=128;
    ram[0xc442]=ram[0xc443]=255;
    call(0x27d2);
    assert.deepEqual([...ram.slice(0xc442,0xc444)],[forced.direction,0xf0]);
    assert.equal(ram[0xc437],forced.speed);
    assert.equal(ram[0xc43e],forced.speed);
    call(0x391d);
    assert.deepEqual([...ram.slice(0xc42c,0xc42e)],[[32,33],[32,31],[31,32],[33,32]][forced.direction]);
  }
});

function routeMachine(observe,largeMap=false,allowTileMap=false){
  return machine(7,[],false,(pc,r,bank,rom)=>{
    const override=observe(pc,r,bank);
    if(override!==undefined) return override;
    // Skip video transfers, waits and drawing. Keep event dispatch and scrolling counters.
    if([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
        0x2104,0x2155,0x29e2].includes(pc)) return 0xc9;
    if(pc>=0x4000 && pc<0x8000) return rom[(bank-1)*0x4000+pc];
  },allowTileMap,largeMap);
}

test('Local SM83: 06:AF arrival and 00:04 rebuild direction in 07:6097',local,async()=>{
  const rebuilds=[], refresh=[];
  const {rom,ram,call}=await routeMachine((pc,r)=>{
    if(pc===0x3b1f) refresh.push(r[0xc2fd]&15);
    if(pc===0x2232) rebuilds.push(r[0xc2fd]&15);
  });
  const terrain=commands(rom,0x6097);
  for(let n=0;n<16;n++){
    ram.fill(0,0xc000,0xe000);
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2f6]=0xb0;
    ram[0xc2fc]=4;
    ram[0xc2fd]=n;
    ram.set([0xfe,0x61],0xc2a5);
    ram.set([28,33,80,64],0xc42c);
    function event(type,arg){
      ram.set([arg,type],0xc442);
      call(0x391d);
    }
    function check(v){
      const state=new Uint8Array(32);
      state[0]=11;
      state[13]=4;
      state[15]=v;
      const cells=drawTiles(terrain,state,rom);
      for(let y=7;y<=57;y++) assert.equal(ram[0xd020+64*y]&31,cells[32+64*y]&31);
    }
    refresh.length=rebuilds.length=0;
    event(6,0xaf);
    assert.equal(ram[0xc2fd],n);
    assert.deepEqual(rebuilds,[n]);
    check(n);
    assert.deepEqual([...ram.slice(0xc42c,0xc430)],[27,254,80,64]);
    function step(y,expected=y===6 || y===58?[4,0]:[0,0xf0]){
      assert.equal((ram[0xc42d]+4)&255,y);
      call(0x27d2);
      assert.deepEqual([...ram.slice(0xc442,0xc444)],expected);
      call(0x391d);
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x391d);
      assert.equal(ram[0xc43d],0);
      return (ram[0xc42d]+4)&255;
    }
    // Supply ordinary walking between events without simulating joypad input.
    function place(y){
      ram[0xd020+64*((ram[0xc42d]+4)&255)]&=127;
      ram[0xc42d]=y-4;
      ram[0xd020+64*y]|=128;
    }
    function enter(){
      place(6);
      return step(6);
    }
    for(const y of [3,4,5]){ place(y); assert.equal(step(y,[255,255]),y); }
    assert.equal(enter(),n===5 || n===15?7:5);
    assert.equal(ram[0xc2fd],n===4?15:n===5?3:n===15?5:4);
    assert.equal(ram[0xc2f6],0xb0);
    assert.deepEqual(rebuilds,n===5?[5,3]:n===15?[15,5]:[n]);
    check(rebuilds.at(-1));
    if(n===5){
      assert.equal(step(7,[1,0xf0]),6);
      assert.equal(step(6),5);
    }
    if(n!==4 && n!==15) assert.equal(enter(),5);
    if(n!==15) assert.equal(enter(),7);
    for(let y=7;y<=58;y++) assert.equal(step(y),y+1);
    assert.equal(ram[0xc2fd],3);
    assert.equal(ram[0xc2f6],0xb0);
    check(3);
    assert.deepEqual(refresh,n===5?[3,5,3]:[5,3]);
    assert.deepEqual(rebuilds,[n,...refresh]);
    for(const y of [59,60]){ place(y); assert.equal(step(y,[255,255]),y); }
    place(61);
    step(61,[0x32,0]);
    place(62);
    step(62,[0x9d,0]);
    step(63,[0xab,6]);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x10,0x60]);
    assert.equal(ram[0xc2f6],0xb0);
  }
});

test('Local SM83: 00:85 bypass keeps Goddess through 06:A9 and 06:BB to the 06:AC gate',local,async()=>{
  const scene=new Error('first scripted move'), trace=[];
  const arrival=new Error('start of 07:61FE terrain expansion');
  const {ram,call}=await routeMachine((pc,r,bank)=>{
    if(pc===0x2232 && r[0xc2a5]===0xfe && r[0xc2a6]===0x61) throw arrival;
    if(pc===0x710 && bank===11){
      const address=r[0xffa2]+256*r[0xffa3];
      trace.push(address);
      if(address===0x602c) throw scene;
    }
  });
  const initial=call.save();
  for(let n=0;n<16;n++) for(let gate=0;gate<(n<3?1:16);gate++){
    call.restore(initial);
    ram.fill(0,0xc000,0xe000);
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2f6]=0xb0;
    ram[0xc2fc]=n*16+4;
    ram[0xc2fd]=0xe3;
    ram[0xc2fe]=gate<<4;
    ram[0xc2a0]=0xe4;
    call(0x0f48);
    assert.equal(ram[0xc284],0xeb);
    ram[0xc294]=0; // Already consumed.
    const member=ram.slice(0xc280,0xc2a0);
    ram.set([0x97,0x60],0xc2a5);
    ram.set([27,59,80,64],0xc42c);
    ram.set([0xab,6],0xc442);
    call(0x391d);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x10,0x60]);
    assert.equal(Boolean(ram[0xd020+30*64]&128),n<=1);
    // Force the trigger tile even when an NPC blocks the approach.
    function visit(x,y,arg=255,type=255){
      ram[0xd000+((ram[0xc42d]+4)&255)*64+ram[0xc42c]+5]&=127;
      ram.set([x-5,y-4,80,64],0xc42c);
      const pos=0xd000+64*y+x;
      assert.equal(ram[pos]&128,0);
      if(type===255) assert.equal(ram[0xc520+(ram[pos]&31)],1);
      ram[pos]|=128;
      call(0x27d2);
      assert.deepEqual([...ram.slice(0xc442,0xc444)],[arg,type]);
      call(0x391d);
    }
    trace.length=0;
    if(n<3){
      assert.throws(()=>visit(32,36,0x85,0),e=>e===scene);
      assert.deepEqual(trace,[0x6025,0x602c]);
      continue;
    }
    for(let y=30;y<42;y++) visit(32,y,y===36?0x85:255,y===36?0:255);
    assert.deepEqual(trace,[0x6025,0x6028,0x415c,0x602b]);
    visit(32,42,0xa9,6);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0xf9,0x5f]);
    for(let x=32;x<=40;x++) visit(x,14);
    visit(40,13,0xbb,6);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x7e,0x60]);
    assert.equal(ram[0xc2f6],0xb0);
    assert.deepEqual(ram.slice(0xc280,0xc2a0),member);

    // Only inject normal steps. Let the driver move through both ends and the belt.
    function checkPosition(y){
      assert.deepEqual([...ram.slice(0xc42c,0xc430)],[27,(y-4)&255,80,64]);
    }
    checkPosition(61);
    visit(32,60);
    visit(32,59);
    for(let y=58;y>=6;y--){
      if(y===58) visit(32,y,4,0);
      else {
        checkPosition(y);
        call(0x27d2);
        assert.deepEqual([...ram.slice(0xc442,0xc444)],y===6?[4,0]:[1,0xf0]);
        call(0x391d);
      }
      for(let j=0;j<16 && ram[0xc43d];j++) call(0x391d);
      assert.equal(ram[0xc43d],0);
      checkPosition(y-1);
      assert.equal(ram[0xc2fd],y===6?0xef:0xe4);
    }
    for(let y=4;y>=2;y--) visit(32,y);
    assert.equal(Boolean(ram[0xd060]&128),gate===0);
    if(gate){
      // Destination expansion exceeds the CPU's per-call instruction budget.
      assert.throws(()=>visit(32,1,0xac,6),e=>e===arrival);
      assert.deepEqual([...ram.slice(0xc42c,0xc430)],[24,37,80,64]);
    }
    assert.equal(ram[0xc2f6],0xb0);
    assert.deepEqual(ram.slice(0xc280,0xc2a0),member);
  }
});

test('Local SM83: 00:85 post-battle handlers select Father before 06:B7',local,async()=>{
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  const {rom,ram,call}=await routeMachine(()=>{});
  const entry=scriptEntry(rom,0,0x85);
  for(let n=0;n<3;n++){
    const state=new Uint8Array(32);
    state[0]=11;
    state[12]=n;
    state[13]=4;
    const pending=dialogue(rom,entry,state);
    assert.equal(pending.end,'battle');
    assert.equal(pending.steps.at(-1).pc,0x612d);
    const {steps,end}=dialogue(rom,entry,state,[0]);
    assert.equal(end,'finished');
    const path=steps.filter(s=>s.op===9 || (s.after!=null && [0,12].includes(s.id)) ||
      s.member!=null || s.type===6);
    assert.ok(path.every(s=>s.bank===11));
    assert.deepEqual(path.map(s=>s.pc),[0x612d,0x6153,0x6291,0x63d3,0x47ce,0x63db,0x63dd]);
    const join=path.find(s=>s.member!=null);
    assert.equal(join.member,0xea);
    assert.equal(textRun(rom,15,join.nameAddress,4).text.trim(),'ちちおや');
    assert.equal(path.at(-1).event,0xb7);

    // Run only the state and party handlers on the path predicted for battle result 0.
    ram.fill(0,0xc000,0xe000);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xc2a0]=0xe4;
    ram[0xc2f6]=0xb0;
    ram[0xc2fc]=n*16+4;
    call(0x0f48);
    assert.equal(ram[0xc284],0xeb);
    for(const step of steps){
      if(step.type===6) break;
      if(step.after==null && step.member==null) continue;
      ram[0xff88]=ram[0x2100]=step.bank;
      ram.set([(step.pc+1)&255,(step.pc+1)>>8],0xffa2);
      call(rom.readUInt16LE(0x13d7+2*step.op));
    }
    assert.equal(ram[0xc2f6]>>4,10);
    assert.equal(ram[0xc284],0xea);
    assert.equal(ram[0xc2fc]>>4,n+3);
  }
});

test('Local preview: 07:607E north gate conversation branches at C2D9=67',local,async()=>{
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  const {rom}=await routeMachine(()=>{});
  const entry=scriptEntry(rom,0,0x4c);
  for(const count of [0,66,67,255]){
    const {steps,end}=dialogue(rom,entry,new Uint8Array(32),[count]);
    assert.equal(end,'finished');
    assert.equal(steps[0].threshold,67);
    assert.deepEqual(steps.filter(s=>s.op===0x19).map(s=>[s.type,s.event]),
      count<67?[[1,0x37]]:[[0,0x2f],[0xf0,1]]);
    assert.deepEqual(steps.filter(s=>s.id===16).map(s=>s.after),count<67?[]:[1,0]);
  }
});

test('Local SM83: 00:4C moves onto 06:AC at C2D9 >= 67 even after state 10 resets',local,async()=>{
  const arrival=new Error('start of 07:61FE terrain expansion');
  const snapshots=[];
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570,
    0x3249,0x1a6f]); // text, waits, random NPC movement and field loop back edge
  const {ram,call}=await routeMachine((pc,r,bank)=>{
    if(skip.has(pc)) return 0xc9;
    if(pc===0x710 && bank===11){
      const script=r[0xffa2]+256*r[0xffa3];
      if([0x5460,0x5462,0x5466,0x5177,0x5187].includes(script))
        snapshots.push([script,r[0xc2fe]>>4,Boolean(r[0xd060]&128),(r[0xc42d]+4)&255]);
    }
    if(pc===0x2232 && r[0xc2a5]===0xfe && r[0xc2a6]===0x61) throw arrival;
  });
  const initial=call.save();
  for(let count=0;count<256;count++){
    call.restore(initial);
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2f6]=0xb0;
    ram[0xc2fc]=0x34;
    ram[0xc2fd]=0xe3;
    call(0x0f48);
    ram[0xc294]=0;
    const member=ram.slice(0xc280,0xc2a0);
    ram.set([0xf9,0x5f],0xc2a5);
    ram.set([35,9,80,64],0xc42c);
    ram.set([0xbb,6],0xc442);
    call(0x391d);
    // Place the player at (32,2) after the belt, facing the occupied exit.
    ram[0xd020+61*64]&=127;
    ram[0xd0a0]|=128;
    ram.set([27,254,80,64],0xc42c);
    ram[0xc2fd]=0xef;
    ram[0xc2d9]=count;
    ram[0xc436]=1;
    ram[0xc438]=1;
    ram[0xff89]=1;
    ram.fill(255,0xc442,0xc444);
    snapshots.length=0;
    call(0x3039);
    assert.deepEqual([...ram.slice(0xc442,0xc444)],[0x4c,0]);
    call(0x391d);
    ram[0xff89]=0;
    assert.deepEqual(snapshots,[[0x5460,0,true,2],...(count<67?
      [[0x5462,0,true,2]]:[[0x5466,0,true,2],[0x5177,1,false,2],[0x5187,0,true,1]])]);
    if(count<67){
      call(0x1a43);
      assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x7e,0x60]);
      assert.equal(ram[0xc42d],254);
    }else{
      assert.throws(()=>call(0x1a43),e=>e===arrival);
      assert.deepEqual([...ram.slice(0xc442,0xc444)],[0xac,6]);
      assert.deepEqual([...ram.slice(0xc42c,0xc430)],[24,37,80,64]);
    }
    assert.equal(ram[0xc2f6],0xb0);
    assert.deepEqual(ram.slice(0xc280,0xc2a0),member);
  }
});

async function returnMap({randomIndex=0,observe,allowTileMap=false,arrival,fromHall=false}={}){
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  let atGate=false;
  const transfers=[], scripts=[];
  const {rom,ram,call}=await routeMachine((pc,r)=>{
    if(atGate && dialogue.has(pc)) return 0xc9;
    const override=observe?.(pc,r,call);
    if(override!==undefined) return override;
    if(skip.has(pc)) return 0xc9; // loop back edge, random actor movement, graphics
    if(pc===0x1ad9) transfers.push([r[0xc443],r[0xc442]]);
    if(pc===0x391d && r[0xc443]===0) scripts.push([r[0xc442],(r[0xc42d]+4)&255]);
  },true,allowTileMap);
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2f6]=0xb0;
  ram[0xc2fc]=0x34;
  ram[0xc2fd]=0xef;
  ram[0xc2d9]=67;
  ram[0xc0a9]=randomIndex;
  call(0x0f48);
  ram[0xc294]=0;
  const member=ram.slice(0xc280,0xc2a0);
  if(arrival){ram[0xc2f6]=0;ram[0xc2fc]=0x30;ram[0xc302]=0xd0;}
  ram.set(fromHall?[0x33,0x62]:[0x7e,0x60],0xc2a5);
  ram.set([27,fromHall?48:253,80,64],0xc42c);
  ram.set(arrival??[fromHall?0xc4:0xac,6],0xc442);
  call(0x391d);
  const mapId=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[ram[0xc42c]+5,(ram[0xc42d]+4)&255];
  assert.equal(mapId(),0x61fe);
  if(fromHall){
    const walk=(key,n)=>{for(let i=0;i<n;i++) step(key);};
    const check=(map,y,flags)=>{
      assert.equal(mapId(),map);
      assert.deepEqual(position(),[32,y]);
      assert.equal(ram[0xc2fd],flags);
    };
    const ride=y=>{
      for(let i=0;i<1100 && (position()[1]!==y || ram[0xc43d]);i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
    };
    check(0x61fe,34,0xef);
    walk(128,3);
    step(16);
    check(0x6097,2,0xef);
    walk(128,4);
    ride(59);
    check(0x6097,59,0xe3);
    walk(128,3);
    call(0x1a43);
    check(0x6010,29,0xe3);
    walk(128,13);
    check(0x5ff9,13,0xe3);
    step(128);
    walk(16,8);
    step(64);
    check(0x607e,61,0xf3);
    walk(64,3);
    ride(5);
    walk(64,3);
    check(0x607e,2,0xff);
    atGate=true;
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    atGate=false;
    check(0x607e,1,0xff);
    call(0x1a43);
    assert.equal(mapId(),0x61fe);
    assert.equal(ram[0xc2fd],0xff);
    assert.deepEqual(ram.slice(0xc280,0xc2a0),member);
    assert.deepEqual(transfers,[[6,0xaf],[6,0xab],[6,0xa9],[6,0xbb],[6,0xac]]);
    assert.deepEqual(scripts,[[4,6],[4,58],[0x32,61],[0x9d,62],[0x85,36],
      [0x32,61],[4,58],[4,6],[0x4c,2]]);
    transfers.length=scripts.length=0;
  }
  if(!arrival) assert.deepEqual(position(),[29,41]);
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    assert.equal(ram[0xc43d],0);
    const tile=position();
    call(0x1a43);
    return tile;
  }
  return {rom,ram,call,mapId,position,member,transfers,scripts,step};
}

test('Local SM83: walk every direction from 06:AC arrival in 07:61FE',local,async()=>{
  const {rom,ram,call,mapId,position,member,transfers,step}=await returnMap();
  const state=new Uint8Array(32);
  state[0]=11;
  state.set([3,4,14,15],12);
  const terrain=commands(rom,mapId());
  const cells=drawTiles(terrain,state,rom);
  const map=inventory(rom.subarray(0x1c000,0x20000)).find(m=>m.address===mapId());
  const doors=exits(map,cells);
  assert.equal(doors.length,24);
  for(const {x,y,index} of doors) cells[y*64+x]=64+index;
  assert.deepEqual(ram.slice(0xd000,0xe000).map(v=>v&127),Uint8Array.from(cells));

  // Restore each resting point before trying the next direction. Never walk
  // through an exit as though it were ordinary floor.
  const seen=new Map(), destinations=new Map();
  function enqueue(){
    const key=position().join(',');
    if(!seen.has(key)) seen.set(key,{cpu:call.save(),memory:ram.slice()});
  }
  enqueue();
  for(const saved of seen.values()) for(const key of [16,32,64,128]){
    call.restore(saved.cpu);
    ram.set(saved.memory);
    transfers.length=0;
    const [x,y]=position();
    const [nx,ny]=step(key);
    const [transfer]=transfers;
    assert.ok(Math.abs(nx-x)+Math.abs(ny-y)<=1);
    assert.equal(ram[0xc2f6],0xb0);
    assert.deepEqual(ram.slice(0xc280,0xc2a0),member);
    if(transfer) destinations.set([nx,ny].join(','),[...transfer,mapId(),...position()]);
    else {
      assert.equal(mapId(),0x61fe);
      enqueue();
    }
  }
  assert.equal(seen.size,26);
  assert.deepEqual(Object.fromEntries(destinations),{
    '29,40':[6,0xad,0x607e,32,2],
    '22,41':[6,0x8f,0x5fe8,32,2]
  });
});

async function southBelt(options){
  const {ram,call,mapId,position,member,transfers,scripts,step}=await returnMap(options);
  function check(map,x,y,flags,heart=member[0x14]){
    assert.equal(mapId(),map);
    assert.deepEqual(position(),[x,y]);
    assert.equal(ram[0xc2fd],flags);
    assert.equal(ram[0xc2f6],0xb0);
    const expected=member.slice();
    expected[0x14]=heart;
    assert.deepEqual(ram.slice(0xc280,0xc2a0),expected);
  }
  const flag=options?.fromHall?0x10:0;
  for(let x=28;x>=22;x--) assert.deepEqual(step(32),[x,41]);
  check(0x5fe8,32,2,0xef|flag);
  for(let y=3;y<=6;y++) assert.deepEqual(step(128),[32,y]);
  check(0x5fe8,32,7,0xe5|flag);
  // No further direction input until the belt has moved past the south end.
  for(let y=8;y<=59;y++){
    for(let i=0;i<17;i++){
      call(0x1a43);
      if(!ram[0xc43d]) break;
    }
    assert.equal(ram[0xc43d],0);
    check(0x5fe8,32,y,(y===59?0xe3:0xe5)|flag);
  }
  step(128);
  check(0x5fe8,32,60,0xe3|flag);
  step(128);
  check(0x5fe8,32,61,0xf3);
  assert.deepEqual(step(128),[32,62]);
  check(0x5fe8,32,63,0xd3);
  assert.deepEqual(scripts,[[4,6],[4,58],[0x32,61],[0x9c,62]]);
  call(0x1a43);
  assert.deepEqual(transfers,[[6,0x8f],[6,0x8c]]);
  check(0x5f24,57,8,0xd3);
  return {ram,call,position,transfers,scripts,step,check};
}

test('Local SM83: 06:8F south belt and 00:9C carry Goddess through 06:8C',local,async()=>{
  await southBelt();
});

async function westExit(randomIndex,observe,options={}){
  const route=await southBelt({randomIndex,observe,...options});
  // From (57,8) walk around the east edge, then approach the east 06:A7 tile.
  for(const [key,count] of [[16,1],[128,8],[32,28],[64,3]]){
    for(let i=0;i<count;i++) route.step(key);
  }
  return route;
}

test('Local SM83: encounter on 07:5F24 enters display setup before 06:A7',local,async()=>{
  const display=Error('first LY wait completed');
  const lines=[0,143,151,150];
  let i=0;
  const trace=[];
  await assert.rejects(westExit(0,(pc,r,call)=>{
    if(pc===0x28a1){
      assert.deepEqual([r[0xc42c]+5,r[0xc42d]+4],[30,16]);
      assert.deepEqual([r[0xc0a9],call.save().registers[7],r[0xc455]],[38,2,11]);
    }
    if(pc===0x2df9 && trace.at(-1)===pc) return;
    if([0x28a1,0x1b66,0x0ede,0x191e,0x2ddc,0x2df9].includes(pc)) trace.push(pc);
    if(pc===0x2df9){
      const regs=call.save().registers;
      assert.equal(256*regs[4]+regs[5],0x9c00);
    }
    if(pc===0x2e1e) r[0xff44]=lines[i++];
    if(pc===0x2e28) throw display;
  },{allowTileMap:true}),e=>e===display);
  assert.equal(i,lines.length);
  assert.deepEqual(trace,[0x28a1,0x1b66,0x0ede,0x191e,0x2ddc,0x2df9]);
});

test('Local SM83: 06:A7 reaches 07:5F48 with Goddess when encounter checks miss',local,async()=>{
  const rolls=[];
  const {check,transfers,scripts}=await westExit(38,(pc,r,call)=>{
    if(pc!==0x289f) return;
    const value=call.save().registers[7];
    assert.ok(value>=r[0xc455]);
    rolls.push(r[0xc0a9]);
  });
  assert.deepEqual(rolls,Array.from({length:40},(_,i)=>39+i));
  assert.deepEqual(transfers.at(-1),[6,0xa7]);
  assert.deepEqual(scripts.at(-1),[0x54,54]);
  check(0x5f48,44,54,0xd3);
});

function northStairs({step}){
  // Landings alternate between the east and west stairs.
  let tile;
  for(const [key,count] of [[64,7],[16,1],[64,3],[32,2],[64,3],[16,2],
                           [64,3],[32,2],[64,3],[16,1],[64,2]]){
    for(let i=0;i<count;i++) tile=step(key);
  }
  return tile;
}

test('Local SM83: continuous encounter stream interrupts the last landing before 06:A5',local,async()=>{
  const encounter=Error('encounter');
  const route=await westExit(38,(pc,r,call)=>{
    if(pc!==0x28a1) return;
    assert.deepEqual([r[0xc0a9],call.save().registers[7],r[0xc455]],[104,6,10]);
    throw encounter;
  });
  assert.throws(()=>northStairs(route),e=>e===encounter);
  route.check(0x5f48,43,35,0xd3);
  assert.deepEqual(route.transfers.at(-1),[6,0xa7]);
});

test('Local SM83: 06:A5 preserves the fifth member on entry to 07:5FC9',local,async()=>{
  const rolls=[];
  const route=await westExit(38,(pc,r)=>{
    if(pc===0x289f) rolls.push(r[0xc0a9]);
  });
  route.check(0x5f48,44,54,0xd3);
  assert.equal(route.ram[0xc0a9],78);
  // Isolate this map with a known no-encounter interval. Keep the actual checks.
  route.ram[0xc0a9]=38;
  rolls.length=0;
  assert.deepEqual(northStairs(route),[44,33]);
  assert.deepEqual(rolls,Array.from({length:28},(_,i)=>39+i));
  assert.deepEqual(route.transfers.at(-1),[6,0xa5]);
  route.check(0x5fc9,37,32,0xd3);
});

const northernApproach=[[64,1],[16,1],[64,3],[32,2],[64,3],[16,2],
                        [64,3],[32,2],[64,3],[16,1],[64,4],[32,16],[128,10]];

function walkNorthernPath(step,reverse=false){
  const opposite={16:32,32:16,64:128,128:64};
  for(const [key,count] of reverse?[...northernApproach].reverse():northernApproach){
    for(let i=0;i<count;i++) step(reverse?opposite[key]:key);
  }
}

test('Local SM83: 00:84 battle 02 return opens the three occupied tiles only after refresh and checks re-entry',local,async()=>{
  const refresh=[];
  const occupied=r=>[26,27,28].map(y=>r[0xd000+y*64+21]>>7);
  let terrain;
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  const trace=[];
  let talking=false;
  const route=await westExit(38,(pc,r,call)=>{
    if(!talking) return;
    if(skip.has(pc)) return 0xc9; // text, waits and redraw
    const bank=r[0x2100];
    if(bank===13){
      // Substitute the post-action victory condition, keeping the result check.
      if(pc===0x4000){
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      // Change input at the second read. Keep 4160 -> 01F2 -> 06F4
      // so FF8B is cleared before field party addresses are calculated.
      if(pc===0x4157) r[0xff89]=2;
      if([0x20,0x550,0x437e,0x1915].includes(pc)) return 0xc9;
    }
    if(pc===0xf10){
      assert.equal(r[0xc763],0);
      r.set(terrain,0xd000); // substitute the skipped field restoration
      terrain=null;
    }
    if(pc===0x710 && bank===11){
      const at=r[0xffa2]+256*r[0xffa3];
      if(at===0x6019 || at===0x601a){
        assert.deepEqual([r[0xff8b],r[0xc2f6]>>4,r[0xc293],r[0xc294]],
          [0,11,0x7c,Number(at===0x601a)]);
      }
      if([0x600f,0x6013,0x6023,0x6024].includes(at))
        refresh.push([at,r[0xc2fb]&15,r[0xc302]>>4,...occupied(r)]);
      if([0x6007,0x6009,0x5f3c,0x600c,0x600d,0x6019,0x601a,0x601c].includes(at)) trace.push(at);
    }
    if(pc===0x190f){
      assert.equal(r[0xc7f3],2);
      assert.equal(call.save().registers[1],2);
      trace.push(pc);
      return 0xc9; // skip battle presentation and setup
    }
  },{fromHall:true});
  const {ram,call,step,check,scripts}=route;
  ram[0xc0a9]=38;
  northStairs(route);
  check(0x5fc9,37,32,0xd3);
  walkNorthernPath(step);
  check(0x5fc9,21,25,0xd3);
  assert.ok(ram[0xd000+26*64+21]&128);
  assert.equal(ram[0xc2a1],0);
  ram.set(readFileSync(file).subarray(0xe6,0xef),0xc0e0);
  const before=ram.slice(), cpu=call.save();
  talking=true;
  // Continue from the original counter value after testing both alternatives.
  for(const count of [1,255,0]){
    ram.set(before);
    call.restore(cpu);
    ram[0xc2a1]=count;
    refresh.length=0;
    trace.length=0;
    scripts.length=0;
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    assert.deepEqual(scripts,[[0x84,25]]);
    assert.deepEqual(trace,count===0?[0x6007,0x600d,0x190f,0x6019,0x601a]:
      [0x6007,0x6009,0x5f3c,0x600c,0x600d,0x190f,0x6019,0x601a,0x601c]);
    assert.deepEqual(refresh,[
      [0x600f,0,0,1,1,1],[0x6013,1,0,1,1,1],
      [0x6023,1,13,1,1,1],[0x6024,1,13,0,0,0]
    ]);
    for(let y=26;y<=28;y++) assert.deepEqual(step(128),[21,y]);
  }
  talking=false;
  for(let i=0;i<3;i++)step(64);
  check(0x5fc9,21,25,0xd3,1);
  walkNorthernPath(step,true);
  check(0x5fc9,37,32,0xd3,1);
  step(128);
  check(0x5f48,44,34,0xd3,1);
  assert.deepEqual(route.transfers.at(-1),[6,0xa4]);
  assert.equal(ram[0xc2fb]&15,1);
  assert.equal(ram[0xc302]>>4,13);
  // Re-enter once without changing either state.
  checkReentry(route);
});

function checkReentry({ram,call,step,check,transfers}){
  const before=ram.slice(), cpu=call.save();
  verify(1,13);
  for(let state0b=0;state0b<16;state0b++) for(let state18=0;state18<16;state18++){
    ram.set(before);
    call.restore(cpu);
    ram[0xc2fb]=(ram[0xc2fb]&0xf0)|state0b;
    ram[0xc302]=(ram[0xc302]&15)|(state18<<4);
    verify(state0b,state18);
  }
  function verify(state0b,state18){
    transfers.length=0;
    step(64);
    assert.deepEqual(transfers,[[6,0xa5]]);
    check(0x5fc9,37,32,0xd3,1);
    assert.equal(ram[0xc2fb]&15,state0b);
    assert.equal(ram[0xc302]>>4,state18);
    for(let y=26;y<=28;y++) assert.equal(Boolean(ram[0xd000+y*64+21]&128),state0b===0);
    walkNorthernPath(step);
    check(0x5fc9,21,25,0xd3,1);
    for(let y=26;y<=28;y++) assert.deepEqual(step(128),[21,state0b===0?25:y]);
  }
}


test('Local SM83: fifth member command 38 for all named records',local,async()=>{
  const {rom,ram,call}=await machine(13);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  for(let n=1;n<=11;n++){
    ram.fill(0xa5,0xc280,0xc2a0);
    ram[0xc2f6]=n<<4;
    call(0x0f48);
    checkFifth(rom,ram,n);
    assert.equal(ram[0xc29f],0xa5);
  }
});

test('Local SM83: Fukumen 01:4A to 00:1A replaces E3 with E4 only once',local,async()=>{
  // Skip presentation, waits, text and battle transitions, retaining the field dispatcher.
  const skip=new Set([0x190f,0x1535,0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  for(const talk of [false,true]){
    const encounters=[],updates=[],crossings=[];
    const {rom,ram,call}=await routeMachine((pc,r,bank)=>{
      if(pc===0x3844 || pc===0x3887) return 0; // layer display writes
      if(skip.has(pc)) return 0xc9;
      if(pc===0x4000 && bank===13){
        encounters.push(r[0xc7f3]);
        r[0xc763]=r[0xff8b]=0; // assume normal battle return
        return 0xc9;
      }
      if(pc===0x391d && r[0xc443]===0 && r[0xc442]===0x1a) crossings.push(r[0xc2f7]>>4);
      if(pc===0xf48) updates.push([r[0xc2f6]>>4,r[0xc284]]);
    },true,true);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xff44]=0x90;
    ram[0xc2a0]=0xe4;
    ram.set([0xad,0x4d],0xc2a5);
    ram.set([0x5a,5],0xc442);
    call(0x391d);
    function step(key,n=1){
      for(let j=0;j<n;j++){
        ram[0xff89]=key;
        call(0x1a43);
        ram[0xff89]=0;
        for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
        assert.equal(ram[0xc43d],0);
        call(0x1a43);
      }
    }
    const state=()=>[ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c]+5,ram[0xc42d]+4,ram[0xc2f6]>>4,ram[0xc2f7]>>4];
    assert.deepEqual(state(),[0x4d92,16,9,0,0]);
    if(talk){
      step(128,6);
      step(1);
      assert.deepEqual(state(),[0x4d92,16,14,3,2]);
      checkFifth(rom,ram,3);
      ram[0xc287]=1; // mark current HP to distinguish replacement from an equipment edit
    }
    assert.deepEqual(encounters,talk?[12]:[]);
    step(64,talk?6:1);
    assert.deepEqual(state(),[0x4dad,19,13,talk?3:0,talk?2:0]);
    assert.equal(ram[0xc284],talk?0xe3:0);
    step(64,2);
    assert.deepEqual(state(),[0x4dad,19,11,talk?4:0,talk?3:0]);
    if(talk){
      checkFifth(rom,ram,4);
      ram[0xc287]=1;
      step(128);
      step(64);
      assert.equal(ram[0xc287],1);
    }
    assert.deepEqual(crossings,talk?[2,3]:[0]);
    assert.deepEqual(updates,talk?[[3,0],[4,0xe3]]:[]);
  }
});

async function partyMachine(observe){
  const skip=new Set([0x190f,0x1535,0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const returns=new Map();
  const {rom,ram,call}=await routeMachine((pc,r,bank)=>{
    if(pc===0x3844 || pc===0x3887) return 0;
    if(skip.has(pc)) return 0xc9;
    const pos=r[0xffa2]+256*r[0xffa3];
    observe(pc,r,bank,pos);
    if(pc===0x1490) return 0x3e; // Choose yes.
    if(pc===0x1491) return 0;
    if(pc===0x1492) return 0xc9;
    // Omit non-audio field commands (transfers, items and staging).
    // Keep script calls, state changes and the actual command 38.
    if(pc===0x14a9 && returns.has(bank*65536+pos)){
      const next=returns.get(bank*65536+pos);
      r.set([next&255,next>>8],0xffa2);
      return 0xc9;
    }
    if(pc===0x4000 && bank===13){
      r[0xc763]=r[0xff8b]=0;
      return 0xc9;
    }
  },true,true);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xff44]=0x90;
  ram[0xc2a0]=0xe4;
  return {rom,ram,call,returns};
}

test('Local SM83: party departure index matches the member before each clear',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {files}=await importProject(new Blob([readFileSync(file)]));
  const checked=new Set();
  for(const [path,m] of files) if(path.startsWith('party/')) for(const route of m.departures){
    const key=[route.map,route.eventIndex,route.bank,route.pc].join('/');
    if(checked.has(key)) continue;
    checked.add(key);
    for(let initial=0;initial<=11;initial++) await check(route,initial);
  }
  assert.equal(checked.size,23);
  async function check(route,initial){
    const label=route.map+' '+route.event+' initial '+initial;
    // The second clear in 54FE follows an explicit installation of Lynn.
    const expected=route.bank===10 && route.pc===0x5ebb?7:initial;
    const done=new Error(label);
    let hit=false;
    const battles=[];
    const {rom,ram,call,returns}=await partyMachine((pc,r,bank,pos)=>{
      if(pc===0x4000 && bank===13) battles.push(r[0xc7f3]);
      if(pc!==0x710) return;
      if(hit){
        assert.equal(r[0xc2f6]>>4,0,label);
        throw done;
      }
      if(bank===route.bank && pos===route.pc){
        assert.deepEqual([r[0xc2f6]>>4,r[0xc284]],[expected,expected?0xe0+expected:0],label);
        hit=true;
      }
    });
    const values=Object.assign(new Uint8Array(32),route.initial,{0:initial});
    for(let i=0;i<32;i+=2) ram[0xc2f6+i/2]=values[i]<<4|values[i+1];
    if(initial) call(0xf48);
    const {entry,type,number}=files.get('events/'+route.map+'.json')[route.eventIndex];
    for(const s of dialogue(rom,entry,values,route.answers).steps)
      if(s.fieldReturn && s.events[0]?.type!==7) returns.set(s.bank*65536+s.pc+1,s.fieldReturn);
    const map=parseInt(route.map,16);
    ram.set([map&255,map>>8],0xc2a5);
    ram.set([number,type],0xc442);
    assert.throws(()=>call(0x391d),e=>e===done,label);
    assert.deepEqual(battles,route.battle?.beforeClear?[route.battle.id]:[],label);
  }
});

test('Local SM83: Lynn and Father join and leave through separate event scripts',local,async()=>{
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  for(const terrain of [false,true]){
    const joins=[],battles=[],before=[];
    const {rom,ram,call,returns}=await partyMachine((pc,r,bank,pos)=>{
      if(pc===0x4000 && bank===13) battles.push([r[0xc7f3],r[0xc2f6]>>4]);
      if(pc===0x710 && bank===10 && [0x5ce4,0x5dfe,0x5ebb].includes(pos))
        before.push([pos,r[0xc2f6]>>4,r[0xc284]]);
      if(pc===0xf48) joins.push([r[0xc2f6]>>4,r[0xc284]]);
    });
    ram[0xc2f8]=0x10;
    function run(map,type,n,state,record){
      returns.clear();
      const values=Uint8Array.from({length:32},(_,i)=>(ram[0xc2f6+(i>>1)]>>(i%2?0:4))&15);
      const {steps,end}=dialogue(rom,scriptEntry(rom,type,n),values,[0]);
      assert.equal(end,'finished');
      for(const s of steps) if(s.fieldReturn && s.events[0]?.type!==7)
        returns.set(s.bank*65536+s.pc+1,s.fieldReturn);
      ram.set([map&255,map>>8],0xc2a5);
      ram.set([n,type],0xc442);
      call(0x391d);
      assert.equal(ram[0xc2f6]>>4,state);
      checkFifth(rom,ram,record);
    }
    run(0x524a,1,0x76,5,5);
    run(0x524a,1,0xec,0,5);
    run(0x547f,1,0x93,6,6);
    run(0x54fe,terrain?0:1,terrain?9:0x98,0,7);
    run(0x6010,0,0x85,10,10);
    assert.deepEqual(before,[[0x5ce4,6,0xe6],[0x5dfe,0,0xe6],[0x5ebb,7,0xe7]]);
    assert.deepEqual(joins,[[5,0],[6,0xe5],[7,0xe6],[10,0xe7]]);
    assert.deepEqual(battles,[[11,5],[136,7],[1,0]]);
  }
});

test('Local SM83: 01:E6 recruits the Goddess but the south passage remains occupied',local,async()=>{
  const events=[];
  let talking=false;
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x3c93,0x1570]);
  const {ram,call}=await routeMachine((pc,r)=>{
    if(skip.has(pc) || (talking && dialogue.has(pc))) return 0xc9;
    if(pc===0x391d && r[0xc443]<10) events.push([r[0xc443],r[0xc442]]);
  },true);
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc2fd]=0xef;
  ram[0xc2d9]=67;
  ram[0xc0a9]=38;
  const position=()=>[ram[0xc42c]+5,ram[0xc42d]+4];
  function enter(state,y){
    ram[0xc2fc]=0x30|state;
    ram.set([0x4c,0x63],0xc2a5);
    ram.set([0xbf,6],0xc442);
    call(0x391d);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x33,0x62]);
    assert.deepEqual(position(),[32,41]);
    // Start each experiment on the north side of the passage.
    ram[0xd020+41*64]&=127;
    ram[0xd020+y*64]|=128;
    ram.set([27,y-4,80,64],0xc42c);
    ram[0xc436]=ram[0xc438]=1;
    ram.fill(255,0xc442,0xc444);
  }
  function walk(key,n){
    for(let j=0;j<n;j++){
      ram[0xff89]=key;
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
  }
  enter(3,13);
  walk(64,1);
  assert.deepEqual(position(),[32,13]);
  talking=true;
  ram[0xff89]=1;
  call(0x1a43);
  ram[0xff89]=0;
  talking=false;
  const state=()=>[ram[0xc2f6]>>4,ram[0xc2fc],ram[0xc2fd],ram[0xc2d9],ram[0xc293],ram[0xc294]];
  assert.deepEqual(state(),[11,0x34,0xef,67,0x7c,1]);
  assert.equal(ram[0xc354],0);
  walk(128,21);
  assert.deepEqual(events,[[6,0xbf],[1,0xe6],[7,2]]);
  assert.deepEqual(position(),[32,33]);
  assert.equal(ram[0xd8a0],0xc1);
  const snapshot=ram.slice(), cpu=call.save();
  for(const side of [32,16,0]){
    ram.set(snapshot);
    call.restore(cpu);
    talking=!side;
    if(side) walk(side,1);
    walk(128,2);
    assert.deepEqual(position(),side?[side===32?31:33,34]:[32,33]);
    assert.deepEqual(state(),[11,0x34,0xef,67,0x7c,1]);
  }
  assert.deepEqual(events.at(-1),[1,0]);
  // Counterfactual control at the upper boundary of placement 11.
  talking=false;
  for(const value of [9,10]){
    ram.set(snapshot);
    call.restore(cpu);
    enter(value,33);
    assert.equal(ram[0xd8a0],value===9?0xc1:0x41);
    if(value===10){
      walk(128,3);
      assert.deepEqual(events.at(-1),[0,4]);
      assert.deepEqual(position(),[32,38]);
      assert.equal(ram[0xc2fd],0xe5);
    }
  }
});

test('Local SM83: post-battle 01:E7 removes the hall blocker on return without restoring the Goddess',local,async()=>{
  const trace=[];
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,
    0xe06,0x1045,0xcc2,0x3c93]);
  const {ram,call}=await routeMachine((pc,r,bank)=>{
    if(skip.has(pc)) return 0xc9;
    if(pc===0x391d) trace.push([r[0xc443],r[0xc442]]);
    if(pc===0x710 && bank===10){
      const at=r[0xffa2]+256*r[0xffa3];
      if(at===0x73f9 || at===0x73fc) trace.push([at,r[0xc2f6]>>4,r[0xc2fc]]);
    }
  },true);
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;
  ram[0xc354]=255; // 4C before the battle
  ram[0xc2fc]=0x39; // 00:42 success branch, state 00 remains zero
  ram[0xc2fd]=0xef;
  ram[0xc2d9]=67;
  ram[0xc0a9]=38;
  ram.set([0x33,0x62],0xc2a5);
  ram.set([27,38,80,64],0xc42c);
  ram.set([0x4d,6],0xc442);
  call(0x391d);
  assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x4c,0x63]);
  const before=ram.slice(), cpu=call.save();
  for(const talk of [false,true]){
    ram.set(before);
    call.restore(cpu);
    trace.length=0;
    if(talk){
      // Place the party just south of placement 4, facing north.
      const x=ram[0xc42c]+5, y=(ram[0xc42d]+4)&255;
      ram[0xd000+y*64+x]&=127;
      ram[0xd020+7*64]|=128;
      ram.set([27,3,80,64],0xc42c);
      ram[0xc436]=ram[0xc438]=1;
      ram.fill(255,0xc442,0xc444);
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      assert.deepEqual(trace,[[1,0xe7],[0x73f9,0,0x39],[0x73fc,0,0x3a]]);
    }
    ram.set([0xbf,6],0xc442);
    call(0x391d);
    assert.deepEqual([...ram.slice(0xc2a5,0xc2a7)],[0x33,0x62]);
    assert.equal(ram[0xc2f6]>>4,0);
    assert.equal(ram[0xc354],255);
    assert.equal(ram[0xd8a0],talk?0x41:0xc1);
    assert.equal(ram[0xd660]>>7,Number(talk));
  }
});

test('Local SM83: C354 gates Door and Teleport before destination selection',local,async()=>{
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  let choice;
  const dispatch=new Error('stop at first dialogue instruction');
  const {rom,ram,call,reached}=await machine(1,[0x5e0d,8,0x1b9,0x195,0x5f22,0x5eb1],false,(pc,r,bank,bytes)=>{
    if(pc===0x1b9) r[0xff8c]=choice;
    if(pc===0x191b) return 0xc9;
    if(pc===0x710) throw dispatch;
    if(pc>=0x4000 && pc<0x8000 && bank!==1) return bytes[(bank-1)*0x4000+pc];
  });
  const initial=call.save();
  for(const [id,name,count] of [[0x77,'ドア',3],[0xf3,'テレポート',30]]){
    assert.equal(textRun(rom,15,0x6640+8*id,8).text.trim(),name);
    assert.equal(rom[0x33e80+id],count);
    function use(lock,index){
      choice=index;
      call.restore(initial);
      reached.length=0;
      ram.fill(0,0xc000);
      ram[0xff88]=ram[0x2100]=1;
      ram.set([0xcb,0,0xc9],0xc0e9);
      ram.set([0x3e,0,0xc3],0xc0e4);
      seedDialogueStack(ram);
      ram[0xc2a0]=0xe4;
      ram[0xc207]=100;
      ram[0xc20f]=ram[0xcff0]=id;
      ram[0xc210]=count;
      ram[0xc2f6]=0xb0;
      ram[0xc2fc]=0x34;
      ram.set([0x33,0x62],0xc2a5);
      ram[0xc354]=lock;
      seedMenuStack(ram,call);
      call(0x5bc6);
    }
    for(let lock=1;lock<256;lock++){
      use(lock,0);
      assert.deepEqual(reached,[]);
      assert.deepEqual([ram[0xffb2],ram[0xff9f],ram[0xc210]],[19,19,count]);
    }
    use(0,255);
    assert.deepEqual(reached,[0x5e0d,8,8,0x1b9]);
    assert.equal(ram[0xc210],count);
    // Inject selector results independently of the unlocked menu entries.
    for(let i=0;i<16;i++){
      assert.throws(()=>use(0,i),e=>e===dispatch);
      assert.deepEqual([...call.save().registers.slice(2,4)],[0,0x60+i]);
      assert.equal(ram[0xffa2]+256*ram[0xffa3],scriptEntry(rom,0,0x60+i).pc);
      assert.equal(ram[0xc210],count-1);
    }
  }
});

test('Local SM83: state 18 limits the Door and Teleport cursor, independent of state 19',local,async()=>{
  // Return immediately after the real selector, before charging the item.
  const {ram,call,keys,reached}=await menuMachine(1,[0x5caa]);
  const initial=call.save();
  for(const id of [0x77,0xf3]) for(let packed=0;packed<256;packed++){
    const last=packed>>4;
    for(const down of [0,last,last+1]){
      call.restore(initial);
      ram.fill(0,0xc000);
      ram[0xff88]=ram[0x2100]=1;
      seedDialogueStack(ram);
      ram.set([0xcb,0,0xc9],0xc0e9);
      ram.set([0x3e,0,0xc3],0xc0e4);
      ram[0xc2a0]=0xe4;
      ram[0xc207]=100;
      ram[0xc20f]=ram[0xcff0]=id;
      ram[0xc210]=3;
      ram[0xc2f6]=0xb0;
      ram[0xc2fc]=0x34;
      ram[0xc302]=packed;
      ram.set([0x33,0x62],0xc2a5);
      keys.push(...Array(down).fill(0x10),1);
      call(0x5bc6);
      assert.equal(reached.pop(),0x5caa);
      assert.equal(keys.length,0);
      assert.equal(ram[0xc7ca],last+1);
      assert.equal(ram[0xff8c],Math.min(down,last));
    }
  }
});

test('Local SM83: save loading restores the travel lock and invalid data clears it',local,async()=>{
  const {ram,call}=await machine(1,[0x1cb,0x1c8]); // model SRAM with RAM
  const initial=call.save();
  for(const lock of [0,255]) for(const valid of [true,false]){
    call.restore(initial); // A=0 selects the first save slot
    ram.fill(0,0xa000);
    ram[0xff88]=ram[0x2100]=1;
    ram[0xc354]=255-lock;
    ram[0xa154]=lock;
    const sum=0x1b+0xe4+lock+Number(!valid);
    ram.set([0x1b,0xe4,sum&255,sum>>8],0xa17c);
    call(0x6759);
    assert.equal(ram[0xc354],valid?lock:0);
    assert.equal(ram[0xc2a0],valid?0:0xe4);
  }
});

test('Local SM83: approaches to 00:5C before recruitment',local,async()=>{
  const {rom}=await returnMap();
  const map=inventory(rom.subarray(0x1c000,0x20000)).find(m=>m.address===0x61fe);
  assert.equal(map.refs.length,24);
  const approaches=[];
  for(const ref of map.refs){
    const [type,id]=ref.split(':').map(v=>parseInt(v,16));
    let walking=false;
    const exit=new Error('exit');
    const {ram,call,position,step,mapId}=await returnMap({arrival:[id,type],observe(pc){
      // Direct map transitions bypass the conversation entry. Stop before either.
      if(walking && (pc===0x1ad9 || (pc===0x391d && ram[0xc443]===0))) throw exit;
    }});
    walking=true;
    const seen=new Map(), events=new Set();
    function enqueue(){
      const key=position().join(',');
      if(!seen.has(key)) seen.set(key,{cpu:call.save(),memory:ram.slice()});
    }
    enqueue();
    for(const saved of seen.values()) for(const key of [16,32,64,128]){
      call.restore(saved.cpu);
      ram.set(saved.memory);
      try { step(key); assert.equal(mapId(),0x61fe); enqueue(); }
      catch(e){
        if(e!==exit) throw e;
        events.add(ram[0xc443]*256+ram[0xc442]);
      }
    }
    assert.equal(events.size,2,ref);
    if(events.has(0x5c)) approaches.push([ref,seen.size,...[...events].sort((a,b)=>a-b)]);
  }
  assert.deepEqual(approaches,[['06:AE',63,0x5c,0x6af],['06:C4',63,0x5c,0x6af]]);
});

test('Local SM83: 5FF9 paths to 06:BA and 00:8E with and without 00:55, Apollo FC return',local,async()=>{
  const calls=[];
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  let talking=false,terrain,fieldKeys;
  const battles=[], inventoryChanges=[];
  let south=false, encounters=0, victories=0;
  let branchProbe=false;
  let apollo=false;
  const stage11=[];
  let initialState11;
  const handoff=[], changes=[], speakers=[], reloads=[];
  const boundary=Error('00:4D branch');
  const {rom,ram,call}=await routeMachine((pc,r,bank)=>{
    if((r[0xc2fe]&15)!==initialState11) checkNoFieldMenu(pc,bank);
    if(pc===0x65e && (stage11.at(-1)?.[2]??initialState11)!==(r[0xc2fe]&15))
      stage11.push([bank,r[0xffa2]+256*r[0xffa3],r[0xc2fe]&15]);
    if(pc===0x3077 && r[0xc2a5]===0x33 && r[0xc2a6]===0x62){
      const regs=call.save().registers;
      const addr=regs[4]*256+regs[5];
      const values=Uint8Array.from({length:32},(_,i)=>(r[0xc2f6+(i>>1)]>>(i%2?0:4))&15);
      const slot=1+(addr-0xc600)/16;
      const row=evaluate(placements,values,[]).find(n=>n.slot===slot);
      assert.deepEqual([r[addr]&63,r[addr+2]&63,r[addr+10],r[addr+9]],[row.x,row.y,row.type,row.event]);
      speakers.push([values[13],values[17],slot,row.number,row.type*256+row.event]);
    }
    if(apollo){
      const d=r[0xc2fc]&15,f=r[0xc2fe]&15;
      if(pc===0x339a && (reloads.at(-1)?.[0]!==d || reloads.at(-1)?.[1]!==f))
        reloads.push([d,f]);
      if(pc===0x65e){
        const next=r[0xffa2]+256*r[0xffa3];
        if(changes.at(-1)?.[2]!==d || changes.at(-1)?.[3]!==f) changes.push([bank,next,d,f]);
      }
    }
    if(south){
      if(pc===0x28a1) encounters++;
      if([0x3fbf,0x3fcd,0x3fd0,0x3ff6].includes(pc)){
        inventoryChanges.push([calls.at(-1),pc,r[0xc2d9]]);
        if(pc===0x3fcd) assert.ok(r.subarray(0xc2da,0xc2f6).every(v=>v===0));
        if(pc===0x3ff6){
          for(let n=0;n<14;n++) assert.equal(r[0xc2da+n*2],n<8?9:1);
        }
      }
      if(bank===10 && pc===0x710 && r[0xffa2]===0x90 && r[0xffa3]===0x7f) assert.fail("Battle B input leaked into field dialogue");
      if(pc===0x2cbe || dialogue.has(pc)) return 0xc9; // skip transition and dialogue display
      if(pc===0x3844 || pc===0x3887) return 0; // omit display writes on layer change
    }
    if(branchProbe && bank===11 && pc===0x710 && r[0xffa3]===0x54 && [0x6c,0x70].includes(r[0xffa2])){
      assert.equal(r[0xffa2],r[0xc2d9]===0?0x6c:0x70);
      throw boundary;
    }
    if(talking && dialogue.has(pc)) return 0xc9;
    if(pc===0x190f){
      battles.push(r[0xc7f3]);
      return 0xc9;
    }
    // One 06:B7 route runs the final action instead of assuming victory.
    if(apollo){
      const state=()=>[r[0xc2f6]>>4,r[0xc2fc]&15,r[0xc287]+256*r[0xc288]];
      if(bank===13 && pc===0x4000){
        assert.equal(r[0xc7f3],0x80);
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xe000);
        for(let p=0xd000;p<=0xd400;p+=256){
          r[p]=r[p+1]=1;
          r[p+42]=255;
          r[p+65]=100;
        }
        r.set(r.subarray(0xc287,0xc289),0xd441);
        r[0xd500]=r[0xd501]=r[0xcfc0]=1;
        r[0xd50a]=0xfe;
        r[0xd543]=0xfc;
        r[0xd545]=9;
        r.set([0,5,255],0xd803);
      }
      if(bank===13 && pc>=0x4000 && pc<=0x4002) return [0xc3,0x7b,0x41][pc-0x4000];
      if(bank===12 && [0x20,0x1e0,0x1e3].includes(pc)) return 0xc9;
      if(bank===13 && pc===0x4274)
        handoff.push([pc,...state(),r[0xd401],r[0xd441]+256*r[0xd442]]);
      if(bank===13 && pc===0x437e) return rom[0x3437e]; // keep party writeback
      if(pc===0xf10) handoff.push([pc,...state()]);
      if(pc===0xf48) handoff.push([r[0xffa2]+256*r[0xffa3],...state(),r[0xc284]]);
      if(pc===0x65e){
        const next=r[0xffa2]+256*r[0xffa3];
        if((bank===11 && [0x6515,0x653e,0x6544,0x66c7].includes(next)) ||
           (bank===10 && next===0x728d)) handoff.push([next,...state()]);
      }
    }
    // Use the same post-action victory fixture as 00:84.
    if(bank===13){
      if(pc===0x4000){
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157){fieldKeys=r[0xff89];r[0xff89]=2;}
      if([0x20,0x550,0x437e,0x1915].includes(pc)) return 0xc9;
    }
    if(pc===0xf10){
      r[0xff89]=fieldKeys;
      if(r[0xc7f3]===0xff) victories++;
      assert.equal(r[0xc763],0);
      r.set(terrain,0xd000);
      terrain=null;
    }
    if([0x1a6f,0x3249,0x212c,0x2178].includes(pc)) return 0xc9;
    if(pc===0x1ad9 || (pc===0x391d && r[0xc443]<=1)) calls.push(r[0xc443]*256+r[0xc442]);
  },3000000,true);
  const placements=inventory(rom.subarray(0x1c000,0x20000)).find(m=>m.address===0x6233).rows;
  const base=call.save();
  for(const [id,stage,via,total=67,skipChest=false,initial11=0] of [
    [0xb1,0,false],[0xc5,0,false],[0xb1,0,true],
    [0xb7,3,false],[0xb7,3,true],[0xb7,3,false,1],[0xb7,3,true,1],
    [0xa8,0,false,67],[0xa8,0,true,67],[0xa8,0,false,67,true],[0xa8,0,true,67,true],
    [0xa3,0,false,59],[0xa3,0,true,59],[0xa3,0,false,67],[0xa3,0,true,67],[0xa8,0,false,67,false,1]
  ]){
    call.restore(base);
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    stage11.length=speakers.length=0;
    initialState11=initial11;
    ram[0xc2fe]=initial11;
    ram[0xc2fc]=stage<<4;
    ram[0xc302]=0xd0;
    ram[0xc2d9]=total;
    ram[0xc2fd]=0xf3;
    ram[0xc0a9]=38;
    if(stage===3){ram[0xc2a0]=0xe4;ram[0xc2f6]=0xa0;call(0x0f48);}
    south=id===0xa8 || id===0xa3;
    encounters=victories=inventoryChanges.length=0;
    if(south){
      ram[0xff44]=0x90;
      ram[0xc2a0]=0xe4;
      ram[0xc2fd]=0xe3;
      ram.set([0xf9,0x5f],0xc2a5);
      call(0xf48);
    }
    if(id===0xa3){
      ram[0xc302]=0xc0;
      ram[0xc2fd]=0xd3;
      ram.set([0xbe,0x5f],0xc2a5);
      ram.set([3,7,80,64],0xc42c);
    }
    ram.set([id,6],0xc442);
    call(0x391d);
    calls.length=0;
    if(!south) call(0x1a43);
    function walk(path){
      for(const c of path){
        ram[0xff89]={L:32,R:16,U:64,D:128}[c];
        call(0x1a43);
        ram[0xff89]=0;
        for(let n=0;n<16 && ram[0xc43d];n++) call(0x1a43);
        assert.equal(ram[0xc43d],0);
        call(0x1a43);
      }
    }
    const location=()=>[ram[0xc2a5]+256*ram[0xc2a6],(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
    if(id===0xa3){
      walk('U'.repeat(8));
      assert.deepEqual(location(),[0x5fc9,21,29]);
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      assert.equal(battles.at(-1),2);
      assert.deepEqual([ram[0xc2d9],ram[0xc302]>>4],[total+8,13]);
      toSouthEntrance({location,ram,call,walk});
      assert.deepEqual([ram[0xc2f6]>>4,ram[0xc2fc],ram[0xc2fd],ram[0xc2fe]>>4,ram[0xc302]>>4,ram[0xc2d9]],[0,0,0xe3,0,13,total+8]);
    }
    if(south){
      talking=true;
      walk('UUUUU');
      assert.deepEqual(location(),[0x5ff9,30,12]);
      assert.equal(ram[0xc2d9],0);
      call(0x1a43);
      talking=false;
      throughTower({location,ram,call,walk,calls,battles,skipChest});
    }
    assert.deepEqual(location(),id===0xb7?[0x5ff9,30,12]:[0x5ff9,32,27]);
    if(via){
      walk(id===0xb7?'LLLLLDDDDDDD':'LLLLUUULLLUUUUU');
      assert.deepEqual(location(),[0x6174,24,23]);
      assert.equal(ram[0xc302],0xe0);
      walk('D');
      assert.deepEqual(location(),[0x5ff9,25,20]);
      walk('RRRRRUUUUUUUUR');
    }else if(id===0xb7) walk('R');
    else walk('LL'+'U'.repeat(15)+'R');
    assert.deepEqual(location(),[0x6010,23,31]);
    assert.deepEqual(calls,via?[0x31,0x55,0x6c7,0x31,0x6ba]:
      id===0xb7?[0x31,0x6ba]:[0x31,0x31,0x6ba]);
    assert.equal(ram[0xc302],via?0xe0:0xd0);
    if(!south && stage!==3) continue;
    if(south){
      const expected=id===0xa3?19:15;
      assert.deepEqual([encounters,victories,ram[0xc324]&4],[expected,expected,0]);
    }
    walk('RRRRRRRRRUU');
    assert.deepEqual(location(),[0x6010,32,29]);
    talking=true;
    const before=ram.slice(),cpu=call.save(),length=calls.length;
    // Branch-only probes are isolated from the uninterrupted route.
    branchProbe=true;
    for(let count=0;!south && total===67 && count<256;count++){
      ram[0xc2d9]=count;
      ram[0xff89]=1;
      assert.throws(()=>call(0x1a43),e=>e===boundary);
      ram.set(before);
      call.restore(cpu);
      calls.length=length;
    }
    branchProbe=false;
    if(skipChest){
      assert.equal(ram[0xc2d9],0);
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      talking=false;
      call(0x1a43);
      assert.deepEqual(location(),[0x6010,32,29]);
      assert.equal(calls.at(-1),0x4d);
      continue;
    }
    assert.equal(ram[0xc2d9],south?1:total);
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    talking=false;
    call(0x1a43);
    toApollo({location,ram,call,walk});
    assert.equal(ram[0xc302],via?0xe0:0xd0);
    apollo=id===0xb7 && total===1 && !via;
    walk('U');
    ram[0xff89]=1;
    talking=true;
    call(0x1a43);
    ram[0xff89]=0;
    assert.deepEqual(calls.slice(-8),[0x4d,0x6aa,0x32,4,4,0x9e,0x5c,0x8e]);
    assert.equal(ram[0xc302],via?0xf0:0xe0);
    const progress=south?0x40:0x30;
    assert.equal(ram[0xc2fc],progress+2);
    assert.deepEqual(location(),[0x6233,32,13]);
    walk('R');
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    assert.equal(ram[0xc2fc],progress+3);
    walk('U');
    ram[0xff89]=1;
    call(0x1a43);
    ram[0xff89]=0;
    // 00:85 and 01:E6 bracket their temporary placements with +1 and -1.
    assert.deepEqual(stage11,[
      ...(south?[[11,0x612a,initial11+1],[11,0x6132,initial11]]:[]),
      [10,0x725a,initial11+1],[10,0x728a,initial11]
    ]);
    assert.deepEqual(speakers,[
      [0,initial11,3,3,0x8e],[2,initial11,1,4,0x8f],
      [3,initial11,initial11?2:3,initial11?7:9,0x1e6]
    ]);
    assert.equal(ram[0xc2fe]&15,initial11);
    assert.deepEqual(calls.slice(-2),[0x8f,0x1e6]);
    assert.deepEqual([ram[0xc2f6]>>4,ram[0xc2fc],ram[0xc354]],[11,progress+4,0]);
    assert.deepEqual([...ram.slice(0xc293,0xc295)],[0x7c,1]);
    assert.equal(ram[0xc302],via?0xf0:0xe0);
    if(apollo) checkFifth(rom,ram,11);
    apollo=false;
    if(south){
      assert.deepEqual(inventoryChanges,[
        [0x85,0x3fbf,id===0xa3?total+8:total],[0x85,0x3fcd,0],
        [0x8e,0x3fd0,1],[0x8e,0x3ff6,78],
        [0x8f,0x3fbf,78],[0x8f,0x3fcd,0]
      ]);
      assert.equal(ram[0xc2d9],0);
    }
    // Enter the item menu with the recruited party. Keep selection and transfer on one CPU.
    for(const item of [0x77,0xf3]){
      const keys=[...Array(15).fill(0x10),1],reads=[];
      let selection;
      const menu=await routeMachine((pc,r,bank)=>{
        if([0x5eb1,0xa4,0x18,0x1a9,0x1ad,0x191b,0x2d00,0x1a6f,0x3249,0x212c,0x2178].includes(pc) || dialogue.has(pc)) return 0xc9;
        if(pc===0x1a7) return 0x3e;
        if(pc===0x1a8){assert.ok(keys.length);return keys.shift();}
        if(bank===1 && pc===0x5caa) selection=[r[0xc7ca],r[0xff8c]];
        if(bank===7 && pc>=0x6fc0 && pc<0x7000) reads.push(pc);
      },true,true);
      menu.ram[0xff88]=menu.ram[0x2100]=1;
      menu.ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      menu.ram.set(ram.subarray(0xc200,0xc380),0xc200);
      seedDialogueStack(menu.ram);
      menu.ram.set([0xcb,0,0xc9],0xc0e9);
      menu.ram.set([0x3e,0,0xc3],0xc0e4);
      menu.ram[0xc207]=100;
      menu.ram[0xc20f]=menu.ram[0xcff0]=item;
      const count=rom[0x33e80+item];
      menu.ram[0xc210]=count;
      seedMenuStack(menu.ram,menu.call);
      menu.call(0x5bc6);
      assert.equal(menu.call.save().sp,bootSP);
      assert.equal(keys.length,0);
      assert.deepEqual(selection,via?[16,15]:[15,14]);
      const entry=via?0x6ffc:0x6ff8;
      assert.deepEqual(reads,[entry,entry+1,entry+2,entry+3]);
      const r=menu.ram;
      assert.equal(r[0xc210],count-1);
      assert.deepEqual([r[0xc2a5]+256*r[0xc2a6],r[0xc42c]+5,r[0xc42d]+4],
        via?[0x61fe,32,34]:[0x5ff9,25,20]);
      assert.deepEqual([r[0xc2f6]>>4,r[0xc2fc],r[0xc293],r[0xc294]],[11,progress+4,0x7c,1]);
    }
    if(south && initial11){
      walk('UUU');
      assert.deepEqual(location(),[0x6233,32,13]);
      assert.equal(ram[0xc2fc],progress+4);
      assert.equal(calls.at(-1),0x1e6);
      assert.deepEqual(placements[6].condition,{id:0x11,min:1,max:1});
      assert.equal(ram[0xd000+12*64+32]>>7,1);
      // Explore each coordinate once before trying a second conversation.
      const seen=new Map(), exits=new Set();
      function remember(){
        const [map,x,y]=location();
        if(map!==0x6233){
          exits.add(calls.at(-1));
          assert.deepEqual(location(),[0x61fe,32,34]);
          return;
        }
        const key=x+','+y;
        if(!seen.has(key))seen.set(key,[ram.slice(),call.save()]);
      }
      remember();
      const traceLength=calls.length;
      for(const [memory,regs] of seen.values())for(const dir of 'UDLR'){
        ram.set(memory);
        call.restore(regs);
        calls.length=traceLength;
        walk(dir);
        remember();
      }
      assert.equal(seen.size,311);
      assert.deepEqual([...exits],[0x6c4]);
      assert.ok(seen.has('30,11') && seen.has('34,11'));
      for(const key of ['32,12','32,11','32,10','32,42'])assert.ok(!seen.has(key));
      const [memory,regs]=seen.get('32,13');
      ram.set(memory);
      call.restore(regs);
      calls.length=traceLength;
      // Counterfactual control: remove only the collision bit, then restore it.
      ram[0xd000+12*64+32]&=0x7f;
      walk('UUU');
      assert.deepEqual(location(),[0x628c,10,7]);
      assert.equal(calls.at(-1),0x64c);
      ram.set(memory);
      call.restore(regs);
      calls.length=traceLength;
      ram[0xff89]=1;
      call(0x1a43);
      ram[0xff89]=0;
      assert.deepEqual(speakers.at(-1),[4,1,2,7,0x1e6]);
      assert.equal(ram[0xc2fc],progress+4);
      assert.equal(ram[0xc2fe]&15,1);
    }else if(south){
      // Continue on the field CPU. The menu checks above used a copy of the party.
      walk('UUU');
      assert.equal(calls.at(-1),0x64c);
      for(const [map,x,exit] of [[0x628c,10,0x636],[0x62a5,10,0x633],
                               [0x62bc,22,0x62f],[0x62d3,31,0x62c]]){
        assert.deepEqual(location(),[map,x,7]);
        for(let i=0;i<52;i++){
          walk('D');
          assert.equal(ram[0xc2fc],progress+4);
        }
        assert.equal(calls.at(-1),exit);
      }
      assert.deepEqual(location(),[0x62ea,40,7]);
      walk('D'.repeat(32));
      for(let i=0;i<16 && ram[0xc43d];i++)call(0x1a43);
      call(0x1a43);
      assert.equal(ram[0xc43d],0);
      assert.deepEqual(location(),[0x62ea,40,40]);
      assert.equal(ram[0xc2fc],progress+4);
      const before=battles.length,events=calls.length;
      for(let i=0;i<2;i++){
        ram[0xff89]=1;
        call(0x1a43);
        ram[0xff89]=0;
        call(0x1a43);
        assert.deepEqual(calls.slice(events),[0x1b8]);
        assert.deepEqual(battles.slice(before),[0x8e]);
        assert.equal(ram[0xc2fc],progress+5);
        assert.equal(ram[0xd000+41*64+40]>>7,0);
      }
      for(let i=0;i<24 && location()[0]===0x62ea;i++)walk('D');
      assert.deepEqual(location(),[0x630a,6,7]);
      assert.equal(ram[0xc2fc],progress+5);
    }
    talking=false;
  }
  assert.deepEqual(changes,[
    [11,0x6515,1,0],[11,0x6544,2,0],[11,0x66c7,3,0],
    [10,0x7258,4,0],[10,0x725a,4,1],[10,0x728a,4,0]
  ]);
  assert.deepEqual(reloads,[[1,0],[2,0],[3,0],[4,1],[4,0]]);
  // PC or next event byte, state 00, state 0D, field HP, [battle active, battle HP].
  assert.deepEqual(handoff,[
    [0x4274,10,0,700,1,0],[0xf10,10,0,1],[0x6515,10,1,1],
    [0x653e,0,1,1],[0x6544,0,2,1],[0x66c7,0,3,1],[0x728d,11,4,1],
    [0x47cf,11,4,1,0xea]
  ]);
  assert.deepEqual(battles,[128,128,128,128,1,129,128,142,1,129,128,142,1,129,1,129,...Array(4).fill([2,1,129,128,142]).flat(),1,129,128]);
});

test('Local SM83: battle 84 and the return to the 67 gate',local,async()=>{
  const calls=[],battles=[];
  let victories=0,terrain,fieldKeys;
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x28a1,0x2cbe]);
  const {rom,ram,call}=await routeMachine((pc,r,bank)=>{
    if(pc===0x3844 || pc===0x3887) return 0;
    if(skip.has(pc)) return 0xc9;
    if(pc===0x190f){
      battles.push(r[0xc7f3]);
      return 0xc9;
    }
    // Use the same post-action victory fixture as 00:84.
    if(bank===13){
      if(pc===0x4000){
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002) return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157){fieldKeys=r[0xff89];r[0xff89]=2;}
      if([0x20,0x550,0x437e,0x1915].includes(pc)) return 0xc9;
    }
    if(pc===0xf10){
      r[0xff89]=fieldKeys;
      assert.equal(r[0xc7f3],battles[victories++]);
      assert.equal(r[0xc763],0);
      r.set(terrain,0xd000);
      terrain=null;
    }
    if([0x1a6f,0x3249,0x212c,0x2178].includes(pc)) return 0xc9;
    if(pc===0x1ad9 || (pc===0x391d && r[0xc443]<=1)) calls.push(r[0xc443]*256+r[0xc442]);
  },3000000,true);
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff44]=0x90;
  ram[0xc2a0]=0xe4;
  ram[0xc2d9]=63;
  ram[0xc2fd]=0xb3;
  ram[0xc0a9]=38;
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  function pos(){return [ram[0xc2a5]+256*ram[0xc2a6],ram[0xc42c]+5,(ram[0xc42d]+4)&255]}
  const start=ram.slice(),cpuState=call.save();
  for(const stage of [8,10,9]){
    ram.set(start);
    call.restore(cpuState);
    calls.length=battles.length=victories=0;
    ram[0xc2f6]=stage<<4;
    ram.set([0x3c,6],0xc442);
    call(0x391d);call(0x1a43);
    assert.deepEqual(pos(),[0x5b1b,16,12]);
    walk('DDLLDDDDDDDDDDDRRRRRUUU');
    walk('UUA');
    assert.deepEqual(pos(),[0x5b4b,32,42]);
    assert.deepEqual(calls,[0x641,0x3c]);
    if(stage!==9){
      assert.deepEqual(battles,[]);
      assert.equal(ram[0xc2fb]>>4,0);
      walk('UU');
      assert.deepEqual(pos(),[0x5b4b,32,42]);
      continue;
    }
    assert.deepEqual(battles,[0xdc]);
    assert.equal(ram[0xc2fb]>>4,1);
  }
  // Enter from the 63 gate. State 08=B after the race; 09 starts at zero.
  ram.set(start);
  call.restore(cpuState);
  calls.length=battles.length=victories=0;
  ram[0xc2fa]=0xb0;
  ram[0xc2fd]=0xa3;
  ram.set([0x21,6],0xc442);
  call(0x391d);call(0x1a43);
  walk('DDRRRRRRURURU');
  assert.deepEqual(pos(),[0x61fe,19,22]);
  assert.deepEqual(calls,[0x4b,0x622]);
  const resetTrace=()=>{calls.length=battles.length=victories=0;};
  resetTrace();
  reach67({ram,call,walk,pos,calls,battles,resetTrace,compareSkip:true});
  assert.equal(victories,4);
});

test('Local SM83: enemy script 02 chooses an ability and a target for every referenced enemy',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const {enemyAction}=await import('../docs/viewer/enemies.mjs');
  let first;
  const {ram,call,rom,reached}=await machine(13,[0x405b],true,(pc,r,bank)=>{
    if(bank===12 && pc===0x48b7) first??=r[0xcf04];
  });
  const {files}=await importProject(new Blob([rom]));
  const enemies=[...files.values()].filter(e=>e.abilities);
  assert.equal(enemies.length,197);
  function compare(enemy,party=15,turn=0,cfc0=0,seeds=256,groups=1) {
    ram.fill(0,0xc000,0xe000);
    ram.set([0x3e,0,0xc3],0xc0e4);
    ram[0xff8b]=1;
    for(let i=0;i<5;i++) {
      ram[0xd000+i*256]=1;
      ram[0xd001+i*256]=(party>>i)&1;
    }
    ram[0xd500]=ram[0xd501]=1;
    ram[0xd50a]=enemy.id;
    call(0x4038);
    // Extra actors use the fixed F7 branch on turn 0 so they do not draw.
    for(let i=1;i<=2;i++) {
      const base=0xd500+i*256;
      ram[base]=ram[base+1]=(groups>>i)&1;
      ram[base+10]=0xfe;
    }
    ram[0xd848]=turn;
    ram[0xcfc0]=cfc0;
    const init=call.save(), snapshot=ram.slice();
    init.registers[7]=2;
    for(let seed=0;seed<seeds;seed++) {
      first=undefined;
      reached.length=0;
      ram.set(snapshot);
      ram[0xc0a6]=seed;
      call.restore(init);
      call(0x4361);
      assert.deepEqual(enemyAction(rom,enemy,seed,{party,turn,cfc0,groups}),{
        first,slot:ram[0xd546],ability:ram[0xd543],target:ram[0xd545],seed:ram[0xc0a6]
      },JSON.stringify({id:enemy.id,party,turn,cfc0,groups,seed}));
    }
  }
  for(const enemy of enemies) compare(enemy);
  for(let party=1;party<=31;party++) {
    for(const id of [0,255]) compare(enemyRecord(rom,id),party);
  }
  for(const groups of [1,3,5,7]) compare(enemyRecord(rom,0xc8),15,0,0,256,groups);
  const apollo=enemyRecord(rom,254);
  for(const turn of [0,5,6,7,8,9,254,255]) {
    for(const cfc0 of [0,1,2,255]) compare(apollo,0b10110,turn,cfc0);
  }
  for(let turn=0;turn<256;turn++) compare(apollo,31,turn,0,1);
  assert.throws(()=>enemyAction(rom,apollo,0,{party:0}),RangeError);
});

test('Local SM83: Apollo script 05 sets CFC0 before the next script 02 decision',local,async()=>{
  const {apolloSetsFlag,enemyAction}=await import('../docs/viewer/enemies.mjs');
  const {ram,call,rom}=await machine(13,[0x405b],true,(pc,r,bank)=>{
    // End the VM script at the handoff to damage. Keep the flag test intact.
    if(bank===12 && [0x5695,0x5c0d].includes(pc)) return 6;
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
  });
  const run=script=>{
    const state=call.save();
    state.registers[7]=script;
    call.restore(state);
    call(0x4361);
  };
  const apollo=enemyRecord(rom,0xfe);
  for(const turn of [0,6,7,8,19,20,21,22]) for(const hp of [9999,10000,10001]) {
    ram.fill(0,0xc000,0xe000);
    ram.set([0x3e,0,0xc3],0xc0e4);
    ram[0xff8b]=1;
    ram[0xd000]=ram[0xd001]=ram[0xd500]=ram[0xd501]=1;
    ram[0xd50a]=0xfe;
    call(0x4038);
    ram.set([hp,hp>>8],0xd541);
    ram[0xd848]=turn;
    ram.set([0,5,255],0xd803);
    run(2);
    const ability=ram[0xd543];
    assert.equal(ability,enemyAction(rom,apollo,0,{turn}).ability);
    run(5);
    const cfc0=Number(apolloSetsFlag(ability,hp,turn));
    assert.equal(ram[0xcfc0],cfc0,JSON.stringify({turn,hp,ability}));
    ram[0xd848]++;
    run(2);
    assert.equal(ram[0xd543],enemyAction(rom,apollo,0,{turn:turn+1,cfc0}).ability);
  }
});

test('Local SM83: Apollo FC through the victory or defeat branch',local,async()=>{
  const {apolloFC}=await import('../docs/viewer/enemies.mjs');
  const values=Array(5);
  const {ram,rom,call,reached}=await machine(13,[0x405b,0x01e3,0x4251,0x4274],true,(pc,r,bank)=>{
    if(bank===12 && (pc===0x694e || pc===0x6085))
      values[r[0xcf15]]=r[0xcf74]+256*r[0xcf75];
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
  });
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xd500]=ram[0xd501]=1;
  ram[0xd50a]=0xfe;
  call(0x4038);
  ram[0xcfc0]=1;
  ram.set([0,5,255],0xd803);
  const init=call.save(),snapshot=ram.slice();
  init.registers[7]=2;
  for(let mask=1;mask<=31;mask++) for(let seed=0;seed<256;seed++) {
    ram.set(snapshot);
    call.restore(init);
    reached.length=0;
    values.fill(0);
    ram[0xc0a5]=seed;
    const hp=Array.from({length:5},(_,i)=>mask&(1<<i)?[100,237,250,1000,950][i]:0);
    for(const [i,h] of hp.entries()) {
      const p=0xd000+i*256;
      ram[p]=1;
      ram[p+1]=Number(h>0);
      ram.set([h,h>>8],p+65);
    }
    call(0x4361);
    assert.equal(ram[0xd543],0xfc);
    call(0x417b);
    const expected=apolloFC(rom,hp,seed);
    const info=mask+' / '+seed;
    assert.deepEqual(values,expected.values,info);
    for(let i=0;i<5;i++) {
      const p=0xd000+i*256;
      assert.equal(ram[p+65]+256*ram[p+66],expected.remaining[i],info);
      assert.equal(ram[p+1],Number(expected.active[i]),info);
      assert.equal(ram[p+64],hp[i]&&!expected.active[i]?128:0,info);
    }
    assert.equal(ram[0xc0a5],expected.seed,info);
    assert.equal(ram[0xcfc0],0);
    assert.equal(ram[0xd501],0);
    assert.equal(reached.at(-1),expected.victory?0x4274:0x4251,info);
  }
});

test('Local SM83: departure entrances with every fifth member and an empty slot',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const {files,rom}=await importProject(new Blob([readFileSync(file)]));
  const {ram,call}=await routeMachine(()=>undefined,true,true);
  const start=call.save(),seen=new Set();
  for(const [path,m] of files) if(path.startsWith('party/')) for(const route of m.departures){
    const {map,eventIndex}=route;
    const key=map+'/'+eventIndex;
    if(seen.has(key)) continue;
    seen.add(key);
    const {type,number}=files.get('events/'+map+'.json')[eventIndex];
    const address=parseInt(map,16);
    const entrance=departureEntrance(files,rom,route);
    const gate=entrance.condition;
    if(!gate) assert.equal(entrance.cells.length,1);
    const cases=Array.from({length:12},(_,member)=>({0:member}));
    // Vary the placement condition independently. Some terrain streams
    // also branch on state 0F, so check all its values for floor events.
    for(let n=0;n<16;n++) cases.push({[gate?.id??15]:n});
    // NPC 7 can share the same cell as NPC 3 or 9.
    if(map==='6233') for(let n=0;n<16;n++) cases.push({13:n,17:1});
    for(const input of cases){
      call.restore(start);
      ram.fill(0);
      ram[0xff88]=ram[0x2100]=7;
      ram.set([0xcb,0,0xc9],0xc0e9);
      seedDialogueStack(ram);
      ram[0xc2a0]=0xe4;
      const values=Object.assign(new Uint8Array(32),route.initial,input);
      const member=values[0];
      for(let i=0;i<32;i+=2) ram[0xc2f6+i/2]=values[i]<<4|values[i+1];
      if(member) call(0xf48);
      for(const ptr of [0xc2a5,0xc44b]) ram.set([address&255,address>>8],ptr);
      ram.set([0,0,80,64],0xc42c);
      call(0x1b00);
      const {x,y}=entrance.cells?.[0]??entrance;
      const label=key+' '+JSON.stringify(input);
      assert.equal(ram[0xc2f6]>>4,member,label);
      const occupant=evaluate(files.get('npc/'+map+'.json'),values,[]).find(r=>r.slot && r.x===x && r.y===y);
      const present=Boolean(occupant);
      assert.equal(ram[0xd000+y*64+x]>>7,present?1:0,label);
      if(gate) assert.equal(occupant?.number===files.get('events/'+map+'.json')[eventIndex].index,
        values[gate.id]>=gate.min && values[gate.id]<=gate.max,label);
      if(gate && !present) continue;
      ram.set([x-5,y-4+(entrance.cells?0:1),80,64],0xc42c);
      ram[0xc436]=ram[0xc438]=1;
      ram.fill(255,0xc442,0xc444);
      ram[0xff89]=1;
      call(entrance.cells?0x27d2:0x3039);
      const expected=gate?[occupant.event,occupant.type]:[number,type];
      assert.deepEqual([...ram.slice(0xc442,0xc444)],expected,label);
    }
  }
  assert.equal(seen.size,21);
});

// Field input dispatch, Start branch, and bank 1 menu / save paths.
function checkNoFieldMenu(pc,bank){
  if(pc===0x3039 || pc===0x31e1 || (bank===1 && (pc===0x5471 || pc===0x6686 || pc===0x67b6)))
    assert.fail('Unexpected field/menu access at '+pc.toString(16));
}

test('Local SM83: 00:85 state 11 across battle 01, retry and boot',local,()=>checkBattleState11(0x85,1));
test('Local SM83: 01:B6 state 11 across battle 08, retry and boot',local,()=>checkBattleState11(0x1b6,8));

async function checkBattleState11(event,battle){
  const duringBattle=event===0x85;
  const stop=Symbol('boundary'),trace=[],changes=[];
  let outcome,attempt,answer,last,start;
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,
    0x2d00,0x190f,0x28fd,0x2fb1,0x2cbe,0x28a1,0x14e3,0x4a6,0x1518]);
  const {rom,ram:r,call}=await routeMachine((pc,r,bank)=>{
    const state=r[0xc2fe]&15;
    if(state===1){
      checkNoFieldMenu(pc,bank);
      if(last===0 && start)r[0xff89]=8; // Start when the dialogue raises state 11
    }
    if(last!==state){
      changes.push([pc,state]);
      last=state;
      if(!duringBattle){
        assert.equal(r[0xffa2]+256*r[0xffa3],state?0x6306:0x6309);
        if(!state)throw stop; // Before the item handoff.
      }
    }
    if(pc===0xf10 || pc===0x1490 || pc===0x200 || pc===0x26a)trace.push([pc,state,r[0xc763]]);
    if(pc===0x26a)throw stop;
    if(bank===11 && pc===0x710 && r[0xffa2]===0x32 && r[0xffa3]===0x61){
      trace.push([0x6132,state,r[0xc763]]);
      throw stop;
    }
    if(pc===0x1498 || pc===0x3844 || pc===0x3887)return 0;
    if(pc===0x18d5)return 0x3e;
    if(pc===0x18d6)return answer;
    if(pc===0x18d7 || skip.has(pc))return 0xc9;
    if(bank===13){
      if(pc===0x4000){
        assert.equal(r[0xc7f3],battle);
        r.fill(0,0xd000,0xd800);
        const win=attempt>0 || outcome==='win';
        attempt++;
        r[win?0xd001:0xd501]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002)return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157)r[0xff89]=2;
      if(pc===0x4160)r[0xff89]=0;
      if([0x20,0x550,0x437e].includes(pc))return 0xc9;
    }
  },3000000,true);
  const base=call.save();
  for(start of [false,true])for(let gate=0;gate<16;gate++)for(outcome of ['win','loss'])for(answer of [0,1]){
    call.restore(base);r.fill(0,0xc000);
    r[0xff88]=r[0x2100]=7;
    r.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(r);
    r[0xc2a0]=0xe4;
    r[0xff44]=0x90;
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    r[0xc2fb]=gate;
    r[0xc2f6]=0xb0;
    r[0xc2d9]=67;
    r[0xc302]=0xd0;
    r.set([0xf9,0x5f],0xc2a5);
    r.set([25,8,80,64],0xc42c);
    r.set([event&255,event>>8],0xc442);
    changes.length=trace.length=attempt=last=0;
    assert.throws(()=>call(0x391d),e=>e===stop);
    const loss=outcome==='loss', retry=loss && !gate && !answer;
    const restart=loss && !retry;
    assert.equal(attempt,retry?2:1);
    if(!duringBattle){
      assert.deepEqual(trace,[
        ...(loss?[[0xf10,0,1]]:[]),
        ...(loss && !gate?[[0x1490,0,1]]:[]),
        ...(restart?[[0x200,0,1],[0x26a,0,0]]:[[0xf10,0,0]])
      ]);
      assert.deepEqual(changes,restart?[]:[[0x65e,1],[0x65e,0]]);
      continue;
    }
    assert.deepEqual(trace,[
      ...(loss?[[0xf10,1,1]]:[]),
      ...(loss && !gate?[[0x1490,1,1]]:[]),
      ...(restart?[[0x200,1,1],[0x26a,0,0]]:[[0xf10,1,0],[0x6132,0,0]])
    ]);
    // The first fetch after the change is 065E (state setter) or 0077 (RAM clear).
    assert.deepEqual(changes,[[0x65e,1],[restart?0x77:0x65e,0]]);
  }
}

test('Local SM83: temporary state 11 stays outside field input across dialogue entries',local,async()=>{
  const skip=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x3249,0x212c,0x2178,0x2cbe,0x190f,0x28fd,0x2fb1,0x28a1,0x14e3,0x4a6,0x1518,0x2d00]);
  const changes=[];
  const restored=Symbol('first return to zero');
  // Stop at restoration, before subsequent item handoffs. Omit graphics,
  // movement waits and battle 08 (normal return). Inject Yes at 1490.
  const {rom,ram,call}=await routeMachine((pc,r,bank)=>{
    const n=r[0xc2fe]&15;
    if(n)checkNoFieldMenu(pc,bank);
    if(n!==(changes.at(-1)??0)){
      changes.push(n);
      if(!n)throw restored;
      r[0xff89]=8;
    }
    if(bank===13 && pc===0x4000){r[0xc763]=r[0xff8b]=0;return 0xc9;}
    if(pc===0x1535)return 0xc9;
    if(pc===0x1490)return 0x3e;
    if(pc===0x1491)return 0;
    if(pc===0x1492)return 0xc9;
    if(pc>=0x38da && pc<=0x38dc)return [0xc3,0x10,0x39][pc-0x38da];
    if(pc===0x3844 || pc===0x3887)return 0;
    if(skip.has(pc))return 0xc9;
  },3000000,true);
  const base=call.save();
  for(const id of [0x14,0x1d,0x30,0x36,0x37,0x38,0x39,0x3a,0x4e,0x5e,0x77,0xa7,0xa8,0x1b6,0x1c2,0x1c3,0x1c4,0x1c5]){
    call.restore(base);
    ram.fill(0,0xc000);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xff44]=0x90;
    ram[0xc2f6]=1;
    ram[0xc2fa]=0x50;
    ram[0xc2b9]=0x79;
    ram.set([0xf9,0x5f],0xc2a5);
    ram.set([25,8,80,64],0xc42c);
    ram.set([id&255,id>>8],0xc442);
    changes.length=0;
    assert.throws(()=>call(0x391d),e=>e===restored,id.toString(16));
    assert.deepEqual(changes,id===0x77?[1,2,0]:[1,0],id.toString(16));
  }
});

test('Local SM83: two enemy actions keep the selected target after a KO',local,async()=>{
  const done=Error('end of queue');
  let actions,disable;
  const {ram,call,rom}=await machine(13,[0x405b,0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
    if(bank!==13) return;
    if(pc===0x4217) throw done;
    if(pc!==0x41f1) return;
    const p=0xd000+r[0xd545]*256;
    actions.push({active:r[p+1],status:r[p+64],hp:r[p+65]+256*r[p+66],
      target:r[0xcf15],rng:[r[0xc0a5],r[0xc0a6]]});
    // Control: make only the chosen slot unavailable while it still has HP.
    if(disable && actions.length===1) r[p+1]=0;
  });
  const start=call.save();
  start.registers[7]=2;
  for(const [id,ability,expectedPairs,expectedKO] of [[0,0x86,117,115],[0xfe,0xf8,40,40]]) {
    let pairs=0,ko=0;
    ram.fill(0,0xc000,0xe000);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xff8b]=1;
    ram[0xd500]=ram[0xd501]=1;
    ram[0xd50a]=id;
    call(0x4038);
    ram[0xd848]=6;
    ram.copyWithin(0xd600,0xd500,0xd600);
    ram.set([0,5,0,6,255],0xd803);
    for(let i=0;i<5;i++) {
      const p=0xd000+256*i;
      ram[p]=ram[p+1]=1;
      ram[p+65]=2;
    }
    const initial=ram.slice();
    for(let seed=0;seed<256;seed++) {
      ram.set(initial);
      ram[0xc0a6]=seed;
      call.restore(start);
      call(0x4361);
      const t=ram[0xd545],p=0xd000+t*256;
      if(t!==ram[0xd645]) continue;
      assert.ok(t<5);
      assert.deepEqual([ram[0xd543],ram[0xd643]],[ability,ability]);
      pairs++;
      const snapshot=ram.slice(),regs=call.save();
      for(const mode of ['low','high','disable']) {
        disable=mode==='disable';
        ram.set(snapshot);
        call.restore(regs);
        if(mode!=='low') ram.set([0x0f,0x27],p+65); // 9999 HP
        actions=[];
        assert.throws(()=>call(0x417b),e=>e===done);
        assert.equal(actions.length,2);
        const [first,second]=actions;
        assert.deepEqual([first.target,second.target,ram[0xd645]],[t,t,t]);
        for(const a of actions) {
          assert.equal(a.active,Number(a.hp>0 && !(disable && a===second)));
          assert.equal(a.status,a.hp?0:128);
        }
        if(!first.hp || disable) {
          assert.equal(second.hp,first.hp);
          assert.deepEqual(second.rng,first.rng);
        } else assert.notDeepEqual(second.rng,first.rng);
        if(mode==='low') {
          if(!first.hp) ko++;
          assert.equal(second.hp,0);
        } else assert.ok(second.hp>0);
        for(let i=0;i<5;i++) if(i!==t) {
          const q=0xd000+i*256;
          assert.deepEqual([ram[q+1],ram[q+64],ram[q+65],ram[q+66]],[1,0,2,0]);
        }
      }
    }
    assert.deepEqual([pairs,ko],[expectedPairs,expectedKO]);
  }
});

test('Local SM83: allied punches and weapons stay in the selected enemy group after a KO',local,async()=>{
  const done=Error('end of queue');
  const actions=[];
  let base;
  const path=[];
  const {ram,call,rom}=await machine(13,[0x405b,0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
    // The VM can fetch the same command byte twice. Track branch order only.
    if(actions.length===1 && path.at(-1)!==pc) {
      if(bank===12 && (pc===0x5286 || pc===0x5288)) path.push(pc);
      if(bank===13 && (pc===0x41e2 || pc===0x41f0)) path.push(pc);
    }
    if(bank!==13) return;
    if(pc===0x4217) throw done;
    if(pc===0x41f1) actions.push({
      target:r[0xcf15],remaining:r[base+1],uses:[r[0xd014],r[0xd114]],
      rng:r[0xc0a5],hp:Array.from({length:4},(_,i)=>{
        const p=base+65+8*i;
        return r[p]+256*r[p+1];
      })
    });
  });
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xd500]=ram[0xd501]=1;
  ram[0xd50a]=0;
  call(0x4038);
  // Three identical groups. Keep two alive to avoid ending the battle.
  for(const p of [0xd500,0xd600,0xd700]) {
    ram.copyWithin(p,0xd500,0xd600);
    ram.set([0,15,39],p+64);
  }
  ram[0xd000]=ram[0xd001]=1;
  ram.set([231,3,20,50,20,10],0xd00c);
  ram.fill(255,0xd012,0xd02d);
  ram.set([1,1,rom[0x33f81]],0xd02a);
  ram.set([0x4f,0,20],0xd012);
  ram.set([0,231,3,0x4f,0,5,0],0xd040);
  ram.copyWithin(0xd100,0xd000,0xd100);
  ram.set([0,0,0,1,255],0xd803);
  const initial=ram.slice(),regs=call.save();
  for(const target of [5,6,7]) for(const mask of [1,3,9,15]) for(const lethal of [false,true]) {
    base=0xd000+256*target;
    ram.set(initial);
    ram[0xd045]=ram[0xd145]=target;
    const size=32-Math.clz32(mask);
    ram[base]=size;
    ram[base+1]=0;
    for(let i=0;i<size;i++) {
      const alive=mask&(1<<i);
      const hp=alive?(lethal && i===0?1:9999):0;
      ram.set([alive?0:128,hp,hp>>8],base+64+8*i);
      if(alive) ram[base+1]++;
    }
    // Keep the first punch fixed. Only the second actor changes weapon.
    const weapons=target===5 && mask<=3?[0x4f,1,4,8,0x0a,0x0f,0x15,0x6d,0x71]:[0x4f];
    const count=ram[base+1],snapshot=ram.slice();
    for(const weapon of weapons) for(let seed=0;seed<256;seed++) {
      ram.set(snapshot);
      ram[0xd112]=ram[0xd143]=weapon;
      path.length=0;
      ram[0xc0a5]=seed;
      call.restore(regs);
      actions.length=0;
      assert.throws(()=>call(0x417b),e=>e===done);
      assert.equal(actions.length,2);
      const [first,second]=actions;
      assert.deepEqual([first.target,second.target,ram[0xd145]],[target,target,target]);
      assert.deepEqual(first.uses,[19,20]);
      assert.equal(first.rng,(seed+2)&255);
      assert.equal(first.remaining,count-Number(lethal));
      assert.equal(first.hp[0]===0,lethal);
      assert.ok(first.hp[0]<9999);
      if(!first.remaining) {
        assert.deepEqual(path,[0x5288,0x41e2]);
        assert.equal(ram[0xd146],255);
        assert.deepEqual(second,first);
      } else {
        assert.deepEqual(second.uses,[19,19]);
        assert.deepEqual(path,[0x5286,0x41e2,0x41f0]);
        assert.equal(ram[0xd146],0);
        if(weapon===0x4f) assert.equal(second.rng,(seed+4)&255);
        assert.equal(second.remaining,first.remaining);
        const hit=lethal?(mask===9?3:1):0;
        for(let i=0;i<size;i++) {
          if(i!==hit) assert.equal(second.hp[i],first.hp[i]);
          else if(weapon===0x4f) assert.ok(second.hp[i]<first.hp[i]);
          else assert.ok(second.hp[i]<=first.hp[i]);
        }
      }
      for(const p of [0xd500,0xd600,0xd700]) if(p!==base) {
        assert.deepEqual([ram[p+1],ram[p+64],ram[p+65],ram[p+66]],[1,0,15,39]);
      }
    }
  }
});

test('Local SM83: last use and FE from attack to menu and field writeback',local,async()=>{
  const menu=await machine(1,[0x6b9f,0x6bed]);
  const path=[],done=new Error('battle checkpoint');
  let item,gear;
  const {ram,rom,call}=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
    if(bank!==13) return;
    if(pc===0x20) return 0xc9;
    if([0x41ed,0x41f0,0x41f1,0x4288,0x40e9,0x437e,0x4292,0x4149].includes(pc))
      path.push([pc,r[gear],r[gear+2],r[item],r[item+1]]);
    if([0x40e9,0x4292,0x4149].includes(pc)) throw done;
  },false,true);
  assert.equal(rom[0x33e80+0x13],1);
  assert.equal(rom[0x33e80+0x7a],0xfe);
  const start=call.save(),blank=ram.slice();
  for(const [id,uses] of [[1,1],[1,2],[1,0xfe],[0x4f,1],[0x13,1],[0x7a,0xfe]]) {
    for(let type=0;type<4;type++) for(let slot=0;slot<8;slot++) for(const hp of [1,9999]){
      call.restore(start);
      ram.set(blank);
      path.length=0;
      ram.set(rom.subarray(0xe6,0xef),0xc0e0);
      ram[0xff8b]=1;
      ram[0xc2a0]=0xe4;
      ram[0xc205]=type;
      ram.fill(255,0xc20f,0xc21f);
      item=0xc20f+2*slot;
      gear=0xd012+3*slot;
      ram.set([id,uses],item);
      for(let i=0;i<5;i++) ram.set([100,0,100,0],0xc207+32*i);
      ram[0xd500]=ram[0xd501]=1;
      call(0x4038);
      ram.set([231,3,20,50,20,10],0xd00c);
      ram.set([0,231,3,id,0,5,slot],0xd040);
      ram.set([0,0,255],0xd803);
      ram.set([hp,hp>>8],0xd541);
      assert.throws(()=>call(0x417b),e=>e===done);
      const left=uses===0xfe?uses:uses-1;
      const victory=hp===1 && !(type===3 && id===0x4f);
      if(type===3 && id===0x4f) assert.equal(ram[0xd541]+ram[0xd542]*256,hp);
      const context=JSON.stringify({id,uses,type,slot,hp,path});
      assert.equal(ram[0xd501],victory?0:1,context);
      if(!victory){
        menu.ram.set(ram.subarray(0xd000,0xd100),0xd000);
        menu.ram[0xff8b]=1;
        menu.ram[0xff8c]=slot;
        menu.ram.fill(255,0xd043,0xd047);
        menu.call(0x6bac);
        assert.equal(menu.reached.pop(),left?0x6bed:0x6b9f,context);
        // Enter the successful escape path without rolling escape odds.
        call.restore(start);
        assert.throws(()=>call(0x4146),e=>e===done);
      }
      const after=[id,left,id,uses];
      const field=type<2 && !left?[255,255]:[id,left];
      assert.deepEqual(path,[
        [0x41ed,id,uses,id,uses],
        ...(uses===0xfe?[]:[[0x41f0,id,uses,id,uses]]),
        [0x41f1,...after],[victory?0x4288:0x40e9,...after],
        [0x437e,...after],[victory?0x4292:0x4149,id,field[1],...field]
      ],context);
    }
  }
});

test('Local SM83: last punch against enemy 00 separates misses from zero damage',local,async()=>{
  const done=new Error('after attack');
  let applied=false;
  const {ram,rom,call}=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc)) return 0xc9;
    if(bank===12 && pc===0x694e) applied=true;
    if(bank===13 && pc===0x41f1) throw done;
  });
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xc2a0]=0xe4;
  ram[0xc205]=3;
  ram.fill(255,0xc20f,0xc21f);
  ram.set([0x4f,1],0xc20f);
  for(let i=0;i<5;i++) ram.set([100,0,100,0],0xc207+32*i);
  ram[0xd500]=ram[0xd501]=1;
  call(0x4038);
  assert.deepEqual([ram[0xd00b],ram[0xd50f],ram[0xd511],ram[0xc0a5]],[3,3,6,0]);
  ram.set([231,3,20,50,20,10],0xd00c);
  ram.set([0,231,3,0x4f,0,5,0],0xd040);
  ram.set([0,0,255],0xd803);
  ram.set([15,39],0xd541);
  const initial=ram.slice(),regs=call.save();
  const word=p=>ram[p]+256*ram[p+1];
  const random=i=>rom[0x3c000+(i&255)];
  assert.deepEqual([random(1),random(2)],[180,154]);
  // Only the battle record changes. Speed 70 is a positive control for misses.
  for(const [type,speed,defense,...expected] of [
    [0,3,6,0,0,256],[1,3,6,0,0,256],[2,3,6,0,0,256],
    [3,3,6,0,56,200],[3,3,4,0,6,250],[3,3,5,0,31,225],[3,70,6,82,40,134]
  ]){
    let misses=0,zeros=0,positive=0;
    for(let seed=0;seed<256;seed++){
      ram.set(initial);
      call.restore(regs);
      ram[0xd00b]=type;
      ram[0xd50f]=speed;
      ram[0xd511]=defense;
      ram[0xc0a5]=seed;
      applied=false;
      assert.throws(()=>call(0x417b),e=>e===done);
      const count=type===3?85:1;
      const threshold=97-2*Math.max(0,speed-50);
      const hit=random(seed+1)%(count+1)<=threshold;
      const power=(90-count)*4+random(seed+2)%51;
      const damage=hit?Math.max(0,power-defense*5)*(count===1?3:1):0;
      const label=[type,speed,defense,seed].join('/');
      assert.deepEqual([ram[0xcfab],ram[0xcfb9],ram[0xcfb3],ram[0xc0a5],ram[0xd014]],
        [50,count,threshold,(seed+1+Number(hit))&255,0],label);
      assert.deepEqual([word(0xcf74),word(0xd541),applied],[damage,9999-damage,damage>0],label);
      if(!hit) misses++;
      else if(!damage) zeros++;
      else positive++;
    }
    assert.deepEqual([misses,zeros,positive],expected);
  }
});

test('Local SM83: Battle replay inputs place the NPC or floor at each indexed entrance',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const {files,rom,ids}=await importProject(new Blob([readFileSync(file)]));
  const {ram,call}=await routeMachine(()=>undefined,true,true);
  const start=call.save();
  let actors=0,floors=0;
  for(const map of ids) for(const route of files.get('battles/'+map+'.json').events){
    const entrance=departureEntrance(files,rom,{...route,map});
    const event=files.get('events/'+map+'.json')[route.eventIndex];
    const label=map+' / '+route.eventIndex;
    const state=Object.assign(new Uint8Array(32),route.initial);
    const address=parseInt(map,16);
    call.restore(start);
    ram.fill(0);
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    for(let i=0;i<32;i+=2)ram[0xc2f6+i/2]=state[i]<<4|state[i+1];
    for(const ptr of [0xc2a5,0xc44b])ram.set([address&255,address>>8],ptr);
    ram.set([0,0,80,64],0xc42c);
    // 1B30 restores both state nibbles from the transfer buffer.
    ram[0xc463]=ram[0xc305];
    call(0x1b00);
    assert.equal(ram[0xc305],state[30]*16+state[31]);
    if(entrance.cells){
      assert.ok(entrance.cells.length,label);
      floors++;
    }else{
      assert.ok(entrance.slot,label);
      actors++;
    }
    for(const {x,y} of entrance.cells??[entrance]){
      assert.equal(ram[0xd000+y*64+x]>>7,entrance.cells?0:1,label);
      ram.set([x-5,y-4+(entrance.cells?0:1),80,64],0xc42c);
      ram[0xc436]=ram[0xc438]=1;
      ram.fill(255,0xc442,0xc444);
      ram[0xff89]=1;
      call(entrance.cells?0x27d2:0x3039);
      if(state[31] && !entrance.cells){
        // Mounted A checks the current cell, not the NPC in front.
        assert.deepEqual([...ram.slice(0xc442,0xc444)],map==='5A89'?[255,255]:[5,0xf0],label);
        continue;
      }
      assert.deepEqual([...ram.slice(0xc442,0xc444)],[event.number,event.type],label);
    }
  }
  assert.deepEqual([actors,floors],[71,21]);
});

test('Local SM83: race re-entry separates NPC placement, mounted A and the battle branch',local,async()=>{
  const {raceMaps}=await import('../docs/viewer/race.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const paths=[];
  const {ram,call,rom}=await routeMachine(pc=>{
    if(pc===0x3162 || pc===0x3183)paths.push(pc);
  },true,true);
  const maps=inventory(rom.subarray(0x1c000,0x20000));
  const start=call.save();
  for(const [stage,address] of raceMaps.entries()){
    const event=0xc9+stage;
    const battle=[6,0x86,7,0x87][stage];
    assert.equal(rom[0x36c70+5*(battle&127)+3+(battle>>7)]&32,32);
    const {x,y}=maps.find(m=>m.address===address).rows.find(r=>r.type===1 && r.event===event);
    const entry=scriptEntry(rom,1,event);
    for(let mount=0;mount<=4;mount++)for(let progress=0;progress<=2;progress++){
      const label=[stage,mount,progress].join('/');
      call.restore(start);
      ram.fill(0);
      ram[0xff88]=ram[0x2100]=7;
      ram.set([0xcb,0,0xc9],0xc0e9);
      seedDialogueStack(ram);
      ram[0xc2a0]=0xe4;
      ram[0xc300+(stage>>1)]=progress<<(stage%2?0:4);
      ram[0xc2ff]=ram[0xc463]=ram[0xc305]=mount;
      for(const ptr of [0xc2a5,0xc44b])ram.set([address&255,address>>8],ptr);
      ram.set([0,0,80,64],0xc42c);
      call(0x1b00);
      assert.equal(ram[0xc305],mount,label);
      assert.equal(ram[0xd000+y*64+x]>>7,Number(progress===1),label);
      if(progress!==1)continue;
      ram.set([x-5,y-3,80,64],0xc42c);
      ram[0xc436]=ram[0xc438]=1;
      ram.fill(255,0xc442,0xc444);
      ram[0xff89]=1;
      paths.length=0;
      call(0x3039);
      assert.deepEqual(paths,[mount?0x3162:0x3183],label);
      const reserved=ram[0xc443]===1 && ram[0xc442]===event;
      assert.equal(reserved,!mount,label);
      if(reserved){
        const state=new Uint8Array(32);
        state[0x14+stage]=progress;
        const {steps,end}=dialogue(rom,entry,state);
        assert.equal(end,'finished');
        assert.equal(steps[2].pc,0x6d88);
        assert.ok(!steps.some(s=>s.op===9));
      }
    }
  }
});

test('Local SM83: race gate defeat stays inside battle retry or restarts before field input',local,async()=>{
  const {raceMaps}=await import('../docs/viewer/race.mjs');
  const stop=Symbol('boundary'),trace=[];
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,
    0x2d00,0x190f,0x28fd,0x2fb1,0x2cbe,0x28a1,0x14e3,0x4a6,0x1518]);
  let stage,attempt,answers,terrain,boundary;
  const {rom,ram:r,call}=await routeMachine((pc,r,bank)=>{
    const progress=(r[0xc300+(stage>>1)]>>(stage%2?0:4))&15;
    if(progress===1){
      checkNoFieldMenu(pc,bank);
      assert.notEqual(pc,0x1a43);
      assert.notEqual(pc,0x1ad9);
    }
    if([0xf10,0x1490,0x200,0x26a].includes(pc))trace.push([pc,progress,r[0xc763]]);
    if(pc===0x26a || progress===2){
      boundary=progress;
      throw stop;
    }
    if(pc===0xf10)r.set(terrain,0xd000);
    if(pc===0x1498 || pc===0x3844 || pc===0x3887)return 0;
    if(pc>=0x18d5 && pc<=0x18d7)return [0x3e,answers[attempt-1],0xc9][pc-0x18d5];
    if(skip.has(pc))return 0xc9;
    if(bank===13){
      if(pc===0x4000){
        assert.equal(progress,1);
        assert.equal(r[0xc7f3],[6,0x86,7,0x87][stage]);
        terrain=r.slice(0xd000,0xe000);
        r.fill(0,0xd000,0xd800);
        r[attempt++<answers.length?0xd501:0xd001]=1;
        r[0xd50a]=255;
      }
      if(pc>=0x4000 && pc<=0x4002)return [0xc3,0x17,0x42][pc-0x4000];
      if(pc===0x4157)r[0xff89]=2;
      if(pc===0x4160)r[0xff89]=0;
      if([0x20,0x550,0x437e].includes(pc))return 0xc9;
    }
  },3000000,true);
  const base=call.save();
  for(stage=0;stage<4;stage++)for(let mount=1;mount<=stage+1;mount++)
    for(const gate of [0,1])for(answers of gate?[[1]]:[[0],[1],[0,0],[0,1]]){
      // One answer per forced defeat. A final yes is followed by victory.
      call.restore(base);
      r.fill(0,0xc000);
      r[0xff88]=r[0x2100]=7;
      r.set([0xcb,0,0xc9],0xc0e9);
      seedDialogueStack(r);
      r[0xc2a0]=0xe4;
      r[0xff44]=0x90;
      r.set(rom.subarray(0xe6,0xef),0xc0e0);
      r[0xc2fb]=gate;
      r[0xc2ff]=r[0xc305]=r[0xc463]=mount;
      r[0xc2d9]=59+stage-mount+1;
      const address=raceMaps[stage];
      const [x,y]=[[57,37],[44,6],[6,20],[24,20]][stage];
      r.set([address&255,address>>8],0xc2a5);
      r.set([x-5,y-4,80,64],0xc42c);
      r.set([0xc9+stage,1],0xc442);
      trace.length=attempt=0;
      boundary=undefined;
      assert.throws(()=>call(0x391d),e=>e===stop);
      const won=!gate && answers.at(-1)===0;
      assert.equal(boundary,won?2:0);
      assert.equal(attempt,answers.length+Number(won));
      const expected=[];
      for(const _ of answers){
        expected.push([0xf10,1,1]);
        if(!gate)expected.push([0x1490,1,1]);
      }
      if(won){
        expected.push([0xf10,1,0]);
        assert.equal(r[0xc2a1],answers.length);
      }else expected.push([0x200,1,1],[0x26a,0,0]);
      assert.deepEqual(trace,expected);
    }
});

test('Local SM83: sound requests load the indexed BGM and SFX pointers in bank 0E',local,async()=>{
  const {indexSound}=await import('../docs/viewer/sound.mjs');
  const stop=Symbol('before playback');
  const {rom,ram,call}=await machine(14,[],false,pc=>{
    if(pc===0x4251)throw stop;
  });
  const files=new Map();
  indexSound(files,rom);
  const menu=files.get('sound/music-menu.json');
  const bgm=files.get('sound/bgm.json'),sfx=files.get('sound/sfx.json');
  assert.equal(menu.length,17);
  assert.equal(bgm.length,19);
  assert.deepEqual(bgm.filter(b=>b.menuRow<0).map(b=>b.id),[1,15]);
  assert.equal(sfx.length,57);
  const sites=sfx.flatMap(s=>s.direct.map(site=>({...site,id:s.id})));
  assert.equal(sites.length,12);
  assert.deepEqual(sites.filter(s=>s.label).map(s=>[s.id,s.bank,s.pc]),[
    [0x13,1,0x5f01],[0x16,0,0x1c9b],[0x18,0,0x3f89],[0x22,1,0x6566],
    [0x26,13,0x5dce],[0x27,0,0x3d9a],[0x27,15,0x6097],[0x28,0,0x2b84],[0x33,1,0x62e1],
    [0x36,0,0x2973],[0x37,1,0x5f0a],[0x38,13,0x4141]
  ]);
  const word=a=>ram[a]|ram[a+1]<<8;
  const base=call.save();
  for(const sound of [...bgm,...sfx]){
    call.restore(base);
    ram.fill(0,0xc000);
    ram[0xff88]=14;
    const music=sound.ch2!==undefined;
    ram[music?0xffb0:0xffb2]=sound.id;
    assert.throws(()=>call(0x4000),e=>e===stop);
    if(music){
      if(sound.menuRow>=0)assert.equal(menu[sound.menuRow].value,sound.id);
      assert.equal(ram[0xffb3],sound.id);
      assert.deepEqual([word(0xcb1c),word(0xcb04),word(0xcb34)],[sound.ch1,sound.ch2,sound.ch3]);
    }else{
      assert.equal(ram[0xffb2],0);
      assert.deepEqual([word(0xcbc4),word(0xcbc6)],[sound.ch1,sound.ch4]);
      assert.equal(ram[0xcb1a],1);
      assert.equal(ram[0xcb4a],1);
    }
  }
});

test('Local SM83: event sound references replay and dispatch to the expected mailbox',local,async()=>{
  const {importProject}=await import('../docs/reference/project.mjs');
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const stop=Symbol('after request');
  const {rom,ram,call}=await machine(7,[],false,pc=>{
    if(pc===0x3c93)throw stop;
  });
  const {files}=await importProject(new Blob([rom]));
  const base=call.save();
  for(const [kind,mailbox,ids,count,sites] of [['bgm',0xffb0,17,174,64],['sfx',0xffb2,13,199,31]]){
    const all=files.get('sound/'+kind+'.json');
    if(kind==='sfx')for(const [id,arg,total,pcs] of [[0x27,12,10,9],[0x18,18,53,17]]){
      const refs=all[id-1].refs.filter(r=>r.type===0xf0);
      assert.equal(refs.length,total);
      assert.equal(new Set(refs.map(r=>r.bank+':'+r.commandPc)).size,pcs);
      for(const ref of refs){
        const at=(ref.bank-1)*0x4000+ref.commandPc;
        assert.equal(rom[at],0xf0);
        assert.equal(rom[at+1],arg);
      }
    }
    const items=all.map(i=>({...i,refs:i.refs.filter(r=>r.type===7)})).filter(i=>i.refs.length);
    assert.equal(items.length,ids);
    const unique=new Set(),routes=new Set();
    for(const item of items)for(const ref of item.refs){
      const {map,eventIndex,bank,pc,commandPc,initial,answers}=ref;
      const {entry}=files.get('events/'+map+'.json')[eventIndex];
      const {steps}=dialogue(rom,entry,Object.assign(new Uint8Array(32),initial),answers);
      const step=steps.find(s=>s.bank===bank && s.pc===pc);
      const command=step.events.find(e=>e.pc===commandPc);
      assert.equal(command.type,7);
      const offset=(bank-1)*0x4000+commandPc;
      assert.equal(rom[offset],7);
      assert.equal(rom[offset+1],command.arg);
      routes.add([map,eventIndex,offset].join('/'));
      if(unique.has(offset))continue;
      unique.add(offset);
      call.restore(base);
      ram.fill(0,0xc000);
      ram[0xff88]=7;
      ram.set([command.arg,command.type],0xc442);
      assert.throws(()=>call(0x391d),e=>e===stop);
      assert.equal(ram[mailbox],item.id);
      assert.equal(ram[mailbox===0xffb0?0xffb2:0xffb0],0);
    }
    assert.equal(unique.size,sites);
    assert.equal(routes.size,count);
    assert.equal(items.reduce((n,item)=>n+item.refs.length,0),count);
  }
});

test('Local SM83: direct SFX requests from saved destination and HP decrement',local,async()=>{
  const stop=Symbol('after request');
  const {ram,call}=await machine(7,[],false,pc=>{
    if(pc===0x1c9d || pc===0x2975)throw stop;
  });
  const base=call.save();
  for(let y=0;y<256;y++){
    call.restore(base);
    ram.fill(0,0xc000);
    ram[0xc443]=6;
    ram[0xc442]=255;
    ram.set([0x5e,0x5a,12,y],0xc316);
    assert.throws(()=>call(0x1bfd),e=>e===stop);
    assert.equal((ram[0xc42d]+4)&255,y&63);
    assert.equal(ram[0xffb2],y&128?0x16:0);
  }
  call.restore(base);
  ram.fill(0,0xc000);
  const hp=[1,2,10,256,300];
  hp.forEach((n,i)=>ram.set([n&255,n>>8],0xc207+i*32));
  assert.throws(()=>call(0x2952),e=>e===stop);
  assert.deepEqual(hp.map((_,i)=>ram[0xc207+i*32]+256*ram[0xc208+i*32]),[1,1,9,255,299]);
  assert.equal(ram[0xffb2],0x36);
});

test('Local SM83: SFX purchase requires a free slot and enough money',local,async()=>{
  const stop=Symbol('purchase');
  const {rom,call,ram}=await machine(1,[],false,pc=>{
    if([0x6568,0x6577,0x6586].includes(pc))throw stop;
  });
  const base=call.save();
  const id=Array.from({length:128},(_,i)=>i).find(i=>rom[0x3f860+i*3]>1 && !rom[0x3f862+i*3]);
  assert.notEqual(id,undefined);
  const price=rom.readUInt16LE(0x3f860+id*3);
  for(const full of [false,true])for(const delta of [-1,0,1]){
    call.restore(base);
    ram.fill(0,0xc000);
    ram[0xff88]=1;
    const funds=price+delta;
    ram.set([id,5],0xc71d);
    ram.set([funds&255,funds>>8,0],0xc2a2);
    if(!full)ram[0xc2bd]=255;
    assert.throws(()=>call(0x652c),e=>e===stop);
    const paid=!full && delta>=0;
    assert.equal(ram[0xffb2],paid?0x22:0);
    assert.equal(ram[0xc2a2]+256*ram[0xc2a3],paid?delta:funds);
    assert.deepEqual([...ram.slice(0xc2bd,0xc2bf)],paid?[id,5]:[full?0:255,0]);
  }
});

test('Local SM83: SFX field effects shake and invert palettes',local,async()=>{
  for(const [arg,id] of [[12,0x27],[18,0x18]]){
    const frames=[];
    const stop=Symbol('field');
    const {ram,call}=await machine(7,[],false,(pc,r)=>{
      if(pc===0x3cab || pc===0x3c93)throw stop;
      if(pc===0x10)frames.push([r[0xff42],r[0xff43],r[0xff47]]);
      if([0x2f7f,0x10,0x1a97].includes(pc))return 0xc9;
    });
    ram.set([arg,0xf0],0xc442);
    ram[0xff47]=0xe4;
    assert.throws(()=>call(0x391d),e=>e===stop);
    assert.equal(ram[0xffb2],id);
    assert.equal(frames.length,arg===12?24:30);
    if(arg===12){
      assert.ok(frames.some(([y,x])=>x && y));
      assert.deepEqual([...ram.slice(0xff42,0xff44)],[0,0]);
    }else frames.forEach(([, ,p],i)=>assert.equal(p,i%10<4?0x1b:0xe4));
  }
});

test('Local SM83: SFX display routines in banks 0D and 0F',local,async()=>{
  for(const bank of [13,15]){
    const writes=[],stop=Symbol('display');
    const {ram,call}=await machine(bank,[],false,(pc,r)=>{
      // Enter the battle dispatch table with effect $1C in A.
    if(bank===13 && pc>=0x3000 && pc<0x3005)return [0x3e,0x1c,0xc3,0x50,0x53][pc-0x3000];
    if(pc===(bank===13?0x5fbc:0x6063))throw stop;
      if(pc===0x6099)writes.push([r[0xff42],r[0xffb2]]);
      if([0x60be,0x603e,0x5e29,0x10].includes(pc))return 0xc9;
    });
    assert.throws(()=>call(bank===13?0x3000:0x6068),e=>e===stop);
    if(bank===13){
      assert.equal(ram[0xffb2],0x26);
      assert.deepEqual([...ram.slice(0xc8a0,0xc8a4)],[0,64,128,192]);
      assert.deepEqual([...ram.slice(0xc992,0xc995)],[12,13,4]);
    }else{
      assert.deepEqual(writes,Array.from({length:128},(_,i)=>[(-Math.floor(i/2))&255,0x27]));
      assert.equal(ram[0xff42],0);
    }
  }
});

test('Local SM83: SFX and BGM selection counters and simultaneous requests',local,async()=>{
  const stop=Symbol('redraw');
  const {ram,call}=await machine(1,[],false,pc=>{
    if(pc===0x6999 || pc===0x69bb)throw stop;
    if(pc>=0x1a7 && pc<=0x1a9)return [0xf0,0x80,0xc9][pc-0x1a7];
  });
  const base=call.save();
  const input=value=>{
    call.restore(base);
    ram[0xff80]=value;
    assert.throws(()=>call(0x69c4),e=>e===stop);
  };
  for(const [row,max] of [[0,57],[1,19]]){
    ram[0xff9b]=row;
    for(let n=0;n<=max;n++)for(const key of [16,32]){
      ram[0xc70d+row]=n;
      input(key);
      assert.equal(ram[0xc70d+row],key===16?(n?n-1:max):n+1>=max?0:n+1);
    }
  }
  for(let s=0;s<=57;s++)for(let m=0;m<=19;m++){
    ram.set([s,m],0xc70d);
    input(1);
    assert.equal(ram[0xffb2],s);
    assert.equal(ram[0xffb0],m);
  }
});

test('Local SM83: SFX selector branch depends on menu result and both input bits',local,async()=>{
  let destination;
  const stop=Symbol('menu branch');
  const {ram,call}=await machine(1,[],false,pc=>{
    if([0x6999,0x68a5,0x68ba].includes(pc)){
      destination=pc;
      throw stop;
    }
  });
  const base=call.save();
  for(const result of [0,1,255])for(let keys=0;keys<256;keys++){
    call.restore(base);
    ram[0xff8c]=result;
    ram[0xff89]=keys;
    assert.throws(()=>call(0x68a9),e=>e===stop);
    assert.equal(destination,result!==255?0x68ba:(keys&12)===12?0x6999:0x68a5);
  }
});

test('Local SM83: SFX scroll branch requires both clear slots and mode 2',local,async()=>{
  let destination;
  const stop=Symbol('display branch');
  const {ram,call}=await machine(15,[],false,pc=>{
    // Inject slot C=1 then enter the original routine.
    if(pc>=0x3000 && pc<0x3005)return [0x0e,1,0xc3,0x69,0x5f][pc-0x3000];
    if([0x6063,0x6068,0x5f8d].includes(pc)){
      destination=pc;
      throw stop;
    }
  });
  const base=call.save();
  for(const first of [0,1])for(const second of [0,1])for(let mode=0;mode<256;mode++){
    call.restore(base);
    ram[0xd90e]=first;
    ram[0xd987]=second;
    ram[0xd98b]=mode;
    assert.throws(()=>call(0x3000),e=>e===stop);
    assert.equal(destination,first||second?0x6063:mode===2?0x6068:0x5f8d);
  }
});

test('Local SM83: SFX scroll follows battle argument 00 and first group defeat',local,async()=>{
  const stop=Symbol('before next display'),requests=[];
  let end;
  const {ram,call,rom}=await machine(15,[],false,(pc,r)=>{
    if(pc===end)throw stop;
    if(pc===0x6099)requests.push(r[0xffb2]);
    if(pc===0x10 || pc===0x5e29)return 0xc9; // wait and tile writes
  });
  const base=call.save();
  const modes=[];
  for(let arg=0;arg<256;arg++){
    call.restore(base);
    ram[0xc7f3]=arg;
    end=0x5d78;
    assert.throws(()=>call(0x5d53),e=>e===stop);
    if(ram[0xd98b]===2)modes.push(arg);
  }
  assert.deepEqual(modes,[0]);
  assert.deepEqual([...rom.slice(0x2e86e,0x2e870)],[9,0]);
  const groups=await machine(13);
  groups.ram[0xd500]=1;
  groups.ram[0xd50a]=rom[0x36c70];
  groups.call(0x525b);
  assert.equal(groups.ram[0xd920],1);
  ram[0xd920]=groups.ram[0xd920];
  for(const [remaining,blocked,expected] of [[1,0,0],[0,0,128],[0,1,0]]){
    ram[0xd986]=blocked;
    call.restore(base);
    ram[0xc7f3]=0;
    end=0x5d78;
    assert.throws(()=>call(0x5d53),e=>e===stop);
    ram[0xd501]=remaining;
    requests.length=0;
    for(let pass=0;pass<2;pass++){
      call.restore(base);
      end=0x5f5d;
      assert.throws(()=>call(0x5f38),e=>e===stop);
      assert.deepEqual(requests,Array(expected).fill(0x27));
    }
  }
});

test('Local SM83: SFX battle effect lookup distinguishes direct and scripted IDs',local,async()=>{
  const stop=Symbol('effect');
  const script=await machine(12,[],false,pc=>{
    // DE points at the ability lookup in the battle script.
    if(pc>=0x3000 && pc<0x3006)return [0x11,0x87,0x6b,0xc3,0,0x40][pc-0x3000];
    if(pc===0x1e0)throw stop;
  });
  const dispatch=[];
  const display=await machine(13,[],false,(pc,r,b,rom)=>{
    if(b===7 && pc>=0x4000 && pc<0x8000)return rom[0x18000+pc];
    if(pc===0x533e){
      dispatch.push(drawCall.save().registers[7]&63);
      return 0xc9;
    }
    // Skip drawing one frame but consume its second byte.
    if([0xca,0x5240,0x510f].includes(pc))return 0xc9;
    if(pc===0x60d3 || pc===0x60ce)return 0xc9;
  });
  const drawCall=display.call;
  const start=script.call.save(),draw=drawCall.save();
  const matches=[],seen=new Set();
  display.ram[0xcff5]=9;
  for(let id=0;id<256;id++){
    script.call.restore(start);
    script.ram[0xcf13]=id;
    assert.throws(()=>script.call(0x3000),e=>e===stop);
    const effect=script.ram[0xd910];
    assert.equal(effect,script.rom[0x32f86+8*id]);
    drawCall.restore(draw);
    display.ram[0xd910]=effect;
    dispatch.length=0;
    drawCall(0x502c);
    for(const n of dispatch)seen.add(n);
    if(dispatch.includes(0x1c))matches.push(id);
  }
  assert.deepEqual(matches,[]);
  assert.deepEqual([...seen].sort((a,b)=>a-b),[1,3,4,6,7,9,11,12,13,14,15,16,17,18,19,27]);
});

test('Local SM83: SFX Mega Smash falls through from effect 19 into the 1C body',local,async()=>{
  const log=[],end=Symbol('first animation');
  const {ram,rom,call}=await machine(13,[0x405b],true,(pc,r,b)=>{
    if(b===12 && pc===0x1e0){
      log.push(r[0xd910]);
      if(r[0xd910]!==0x19)throw end;
    }
    if(b!==13)return;
    if([0x5d3c,0x5d87,0x5dce,0x5fbc].includes(pc))log.push(pc);
    if(pc===0x5fbc)throw end;
    // Skip graphics transfer and display waits.
    if([0x60ce,0x177,0x17a,0x5e38,0x5e20,0x60d3,0x60be,0x5e48].includes(pc))return 0xc9;
  });
  // Run the post-action check independently, then carry its result into FD.
  const check=await machine(12,[],false,pc=>{
    if(pc>=0x3000 && pc<0x3006)return [0x11,0xce,0x52,0xc3,0,0x40][pc-0x3000];
  });
  const base=call.save(),empty=ram.slice();
  for(const hp of [null,5001,5000,4999]){
    let phase=0;
    if(hp!==null){
      check.ram[0xd50a]=255;
      check.ram[0xcfc0]=1;
      check.ram.set([hp,hp>>8],0xd541);
      check.call(0x3000);
      phase=check.ram[0xcfc0];
      assert.equal(phase,hp<=5000?2:1);
    }
    call.restore(base);
    ram.set(empty);
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    ram[0xff8b]=1;
    ram[0xd500]=ram[0xd501]=1;
    ram[0xd50a]=255;
    call(0x4038);
    ram.set([0,5,255],0xd803);
    ram[0xd000]=ram[0xd001]=1;
    ram[0xd042]=4;
    if(hp!==null)ram.set([hp,hp>>8],0xd541);
    ram[0xd543]=0xfd;
    ram[0xcfc0]=phase;
    log.length=0;
    assert.throws(()=>call(0x417b),e=>e===end);
    assert.deepEqual(log,[[0x15],[0],[0x19,0x5d3c,0x5d87,0x5dce,0x5fbc]][phase]);
    if(phase===2)assert.equal(ram[0xffb2],0x26);
  }
});

test('Local SM83: SFX Defense System damage counters, script 02 and FD animation',local,async()=>{
  const {defenseStep,defenseAnimation}=await import('../docs/viewer/enemies.mjs');
  const check=await machine(12,[],true,pc=>{
    if(pc>=0x3000&&pc<0x3006)return [0x11,0xce,0x52,0xc3,0,0x40][pc-0x3000];
  });
  const end=Symbol('animation');
  const {ram,rom,call}=await machine(13,[0x405b],true,(pc,r,b)=>{
    if(b===12&&pc===0x1e0)throw end;
  });
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xd500]=ram[0xd501]=1;
  ram[0xd50a]=255;
  call(0x4038);
  ram.set([0,5,255],0xd803);
  ram[0xd000]=ram[0xd001]=1;
  ram[0xd042]=4;
  const init=call.save(),snapshot=ram.slice();
  init.registers[7]=2;
  const r=check.ram;
  const word=a=>r[a]+256*r[a+1];
  r[0xd50a]=255;
  r.set(snapshot.slice(0xd50c,0xd50e),0xd50c);
  let state={hp:word(0xd50c),phase:0,totals:[0,0,0,0]};
  assert.equal(state.hp,10000);
  for(const damage of [0,1000,1,1001,9999,1001,4999,1]){
    const hp=state.hp-damage;
    r.set([hp,hp>>8],0xd541);
    check.call(0x3000);
    state=defenseStep(state,damage);
    assert.deepEqual(state,{phase:r[0xcfc0],hp:word(0xd541),totals:[0,2,4,6].map(i=>word(0xcfc3+i))});
    assert.deepEqual(Array.from(r.slice(0xcfcb,0xcfcf)),state.totals.map(n=>Number(n>1000)));
    assert.equal(r[0xcfcf],state.totals.filter(n=>n>1000).length);
    for(let seed=0;seed<256;seed++){
      ram.set(snapshot);
      call.restore(init);
      ram.set(r.slice(0xcfc0,0xcfd0),0xcfc0);
      ram.set(r.slice(0xd541,0xd543),0xd541);
      ram[0xc0a6]=seed;
      call(0x4361);
      assert.equal(ram[0xd543],0xfd);
    }
    assert.throws(()=>call(0x417b),e=>e===end);
    assert.equal(ram[0xd910],defenseAnimation(state));
  }
  assert.equal(state.phase,2);
});

test('Local SM83: Defense System defeat precedes tally and survives HP restoration',local,async()=>{
  const {defenseStep,defenseAnimation}=await import('../docs/viewer/enemies.mjs');
  const done=Symbol('battle branch');
  let trace,branch;
  const {ram,rom,call}=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc))return 0xc9;
    if(!trace)return;
    const now=[r[0xd501],r[0xcfcf],r[0xcfc0]].join();
    if(trace.at(-1)!==now)trace.push(now);
    if(bank===13 && [0x4217,0x4274,0x4251].includes(pc)){
      branch=pc;
      throw done;
    }
  });
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xc2a0]=0xe4;
  ram[0xc205]=3;
  ram.fill(255,0xc20f,0xc21f);
  ram.set([0x4f,1],0xc20f);
  for(let i=0;i<5;i++)ram.set([100,0,100,0],0xc207+32*i);
  ram[0xd500]=ram[0xd501]=1;
  ram[0xd50a]=255;
  call(0x4038);
  assert.deepEqual([ram[0xd50f],ram[0xd511]],[99,99]);
  // Synthetic speed/defense and last punch. Seed 0 deals 981 HP.
  ram[0xd50f]=3;
  ram[0xd511]=6;
  ram.set([0,231,3,20,50,20,10],0xd00b);
  ram.set([0,231,3,0x4f,0,5,0],0xd040);
  ram.set([0,0,255],0xd803);
  const initial=ram.slice(),regs=call.save();
  const word=a=>ram[a]+256*ram[a+1];
  for(const [phase,count] of [[0,0],[0,3],[1,4],[2,4]]){
    for(const hp of [10000,982,981,980]){
      ram.set(initial);
      call.restore(regs);
      ram.set([hp,hp>>8],0xd541);
      ram[0xcfc0]=phase;
      ram[0xcfcf]=count;
      ram.fill(1,0xcfcb,0xcfcb+count);
      const totals=[0,0,0,0];
      for(let i=0;i<count;i++){
        totals[i]=1001;
        ram.set([233,3],0xcfc3+2*i);
      }
      trace=[];
      assert.throws(()=>call(0x417b),e=>e===done);
      const ko=hp<=981;
      assert.equal(branch,ko?0x4274:0x4217);
      assert.equal(ram[0xd540],ko?128:0);
      assert.equal(ram[0xd501],ko?0:1);
      if(ko)assert.equal(trace[1],[0,count,phase].join());
      // Phase 0 measures from maximum HP even for an injected low starting HP.
      const before=phase===0?10000:hp;
      const next=defenseStep({phase,hp:before,totals},before-hp+981);
      assert.equal(Boolean(next.defeated),ko);
      assert.equal(next.hp,word(0xd541));
      assert.equal(next.phase,ram[0xcfc0]);
      assert.deepEqual(next.totals,[0,2,4,6].map(i=>word(0xcfc3+i)));
      assert.equal(ram[0xcfcf],next.totals.filter(n=>n>1000).length);
      if(ko){
        assert.equal(defenseAnimation(next),null);
        assert.throws(()=>defenseStep(next,1),RangeError);
      }
    }
  }
});

function prepareDefenseParty({ram,rom,call},id){
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xff8b]=1;
  ram[0xc2a0]=0xe4;
  ram[0xd500]=ram[0xd501]=1;
  ram[0xd50a]=255;
  for(let i=0;i<5;i++){
    const p=0xc200+i*32;
    ram.set([231,3,231,3,99,99,99,99],p+7);
    ram.fill(255,p+15,p+31);
    ram.set([id,id===0x7a?254:1],p+15);
  }
  call(0x4038);
  assert.deepEqual([ram[0xd50f],ram[0xd511]],[99,99]);
  ram.set([16,39],0xd541);
  for(let i=0;i<5;i++){
    const p=0xd000+i*256;
    ram.set([1,1],p);
    ram.set([0,231,3,id,0,5,0],p+64);
  }
}

test('Local SM83: Defense System advances between consecutive party attacks',local,async()=>{
  const {defenseStep,defenseExamples}=await import('../docs/viewer/enemies.mjs');
  const done=Symbol('end of action list');
  const hits=[];
  const {ram,rom,call}=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc))return 0xc9;
    if(bank!==13)return;
    if(pc===0x4217)throw done;
    if(pc===0x41f1){
      const word=a=>r[a]+256*r[a+1];
      hits.push({damage:word(0xcf74),count:r[0xcfcf],state:{
        hp:word(0xd541),phase:r[0xcfc0],totals:[0,2,4,6].map(i=>word(0xcfc3+i))
      }});
    }
  },false,500000);
  const blank=ram.slice(),start=call.save();
  const expected={0x13:{12344:256},0x7a:{'01122':256},0x6d:{'00111':171,'00011':85}};
  for(const {id,hits:example} of defenseExamples){
    ram.set(blank);
    call.restore(start);
    prepareDefenseParty({ram,rom,call},id);
    ram.set([0,0,0,1,0,2,0,3,0,4,255],0xd803);
    const snapshot=ram.slice(),regs=call.save(),counts={};
    for(let seed=0;seed<256;seed++){
      ram.set(snapshot);
      call.restore(regs);
      ram[0xc0a5]=seed;
      hits.length=0;
      assert.throws(()=>call(0x417b),e=>e===done);
      assert.equal(hits.length,5);
      if(seed===0)assert.deepEqual(hits.map(h=>h.damage),example);
      let state={hp:10000,phase:0,totals:[0,0,0,0]};
      for(const hit of hits){
        state=defenseStep(state,hit.damage);
        assert.deepEqual(state,hit.state);
        assert.equal(hit.count,state.totals.filter(n=>n>1000).length);
      }
      const path=hits.map(h=>h.count).join('');
      counts[path]=(counts[path]??0)+1;
    }
    assert.deepEqual(counts,expected[id]);
  }
});

test('Local SM83: reserved FD uses Defense System state at execution',local,async()=>{
  const {defenseAnimation,defenseExamples,defenseStep,defenseExampleLoss}=await import('../docs/viewer/enemies.mjs');
  const done=Symbol('after enemy action');
  let before,attacks,first;
  const cpu=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===13 && pc===0x41f1 && attacks.length===before)throw done;
    if(bank===13 && pc===0x41f1)attacks.push(r[0xcf74]+256*r[0xcf75]);
    if(bank===12 && pc===0x1e0 && attacks.length===before)first??=r[0xd910];
    if(bank===12 && [0x1e0,0x1e3].includes(pc))return 0xc9;
  },false,500000);
  const {ram,call}=cpu;
  const blank=ram.slice(),start=call.save();
  for(const {id,hits} of defenseExamples){
    for(const phase of [0,1]){
      ram.set(blank);
      call.restore(start);
      attacks=[];
      prepareDefenseParty(cpu,id);
      if(phase){
        ram[0xcfc0]=1;
        ram[0xcfcf]=4;
        ram.fill(1,0xcfcb,0xcfcf);
        for(let i=0;i<4;i++)ram.set([233,3],0xcfc3+i*2);
      }
      const select=call.save();
      select.registers[7]=2;
      call.restore(select);
      call(0x4361);
      assert.equal(ram[0xd543],0xfd);
      const reserved=ram.slice(),regs=call.save();
      let state={hp:10000,phase,totals:Array(4).fill(phase?1001:0)};
      for(before=0;before<=5;before++){
        ram.set(reserved);
        call.restore(regs);
        attacks=[];
        first=undefined;
        const order=[0,0,0,1,0,2,0,3,0,4,255];
        order.splice(2*before,0,0,5);
        ram.set(order,0xd803);
        cpu.reached.length=0;
        assert.throws(()=>call(0x417b),e=>e===done);
        assert.ok(!cpu.reached.some(entry=>entry.script===2));
        assert.deepEqual(attacks,hits.slice(0,before));
        assert.equal(ram[0xd543],0xfd);
        assert.equal(ram[0xcfc0],state.phase);
        assert.equal(ram[0xcfcf],state.totals.filter(n=>n>1000).length);
        assert.equal(ram[0xd541]+256*ram[0xd542],state.hp);
        assert.equal(first,defenseAnimation(state));
        const result=defenseExampleLoss(cpu.rom,state,id,before);
        assert.deepEqual(result.loss,Array.from({length:5},(_,i)=>999-ram[0xd041+i*256]-256*ram[0xd042+i*256]));
        assert.equal(result.damageSeed,ram[0xc0a5]);
        assert.equal(result.hitSeed,ram[0xc0a6]);
        if(before<5)state=defenseStep(state,hits[before]);
      }
    }
  }
});

async function defenseTrial(){
  const done=Symbol('after FD');
  const cpu=await machine(13,[0x01e3],true,(pc,r,bank)=>{
    if(bank===12 && [0x1e0,0x1e3].includes(pc))return 0xc9;
    if(bank===13 && pc===0x41f1)throw done;
  },false,500000);
  const {ram,rom,call}=cpu;
  prepareDefenseParty(cpu,0x13);
  ram.set([0,5,255],0xd803);
  const blank=ram.slice(),select=call.save();
  select.registers[7]=2;
  return {ram,rom,call,done,blank,select};
}

test('Local SM83: Defense System FD damage and targeting across all stages',local,async()=>{
  const {defenseLoss}=await import('../docs/viewer/enemies.mjs');
  const {ram,rom,call,done,blank,select}=await defenseTrial();
  let misses=0,zeros=0;
  for(const [phase,completed] of [[0,0],[0,1],[0,2],[0,3],[1,4],[2,4]]){
    const state={phase,totals:Array(4).fill(0).fill(1001,0,completed)};
    for(let seed=0;seed<256;seed++){
      ram.set(blank);
      call.restore(select);
      ram[0xcfc0]=phase;
      ram[0xcfcf]=completed;
      ram.fill(1,0xcfcb,0xcfcb+completed);
      for(let i=0;i<completed;i++)ram.set([233,3],0xcfc3+i*2);
      if(phase===2)ram.set([136,19],0xd541);
      ram[0xc0a5]=ram[0xc0a6]=seed;
      call(0x4361);
      assert.equal(ram[0xd543],0xfd);
      const result=defenseLoss(rom,state,ram[0xd545],ram[0xc0a5],ram[0xc0a6]);
      assert.throws(()=>call(0x417b),e=>e===done);
      const loss=Array.from({length:5},(_,i)=>999-ram[0xd041+i*256]-256*ram[0xd042+i*256]);
      assert.deepEqual(loss,result.loss,JSON.stringify({phase,completed,seed}));
      assert.equal(ram[0xc0a5],result.damageSeed);
      assert.equal(ram[0xc0a6],result.hitSeed);
      if(phase===1 && loss.every(n=>n===0)){
        if(ram[0xc0a5]===seed)misses++;
        else zeros++;
      }
    }
  }
  assert.deepEqual([misses,zeros],[6,3]);
});

test('Local SM83: Defense System FD isolates speed, magic and defense',local,async()=>{
  const {defenseLoss}=await import('../docs/viewer/enemies.mjs');
  const {ram,rom,call,done,blank,select}=await defenseTrial();
  function check(phase,seed,speed,magic,defense){
    ram.set(blank);
    call.restore(select);
    ram[0xcfc0]=phase;
    if(phase){
      ram[0xcfcf]=4;
      ram.fill(1,0xcfcb,0xcfcf);
      for(let i=0;i<4;i++)ram.set([233,3],0xcfc3+i*2);
    }
    if(phase===2)ram.set([136,19],0xd541);
    ram[0xc0a5]=ram[0xc0a6]=seed;
    call(0x4361);
    const target=ram[0xd545];
    if(!seed)assert.equal(target,4);
    ram.set([speed,magic,defense],0xd00f+256*target);
    const result=defenseLoss(rom,{phase,totals:[0,0,0,0]},target,ram[0xc0a5],ram[0xc0a6],{speed,defense});
    assert.throws(()=>call(0x417b),e=>e===done);
    const loss=Array.from({length:5},(_,i)=>999-ram[0xd041+i*256]-256*ram[0xd042+i*256]);
    assert.deepEqual([loss,ram[0xc0a5],ram[0xc0a6],phase===1?ram[0xcfb3]:null],
      [result.loss,result.damageSeed,result.hitSeed,result.threshold],JSON.stringify({phase,seed,speed,magic,defense}));
  }
  for(let value=0;value<256;value++){
    for(const phase of [0,1,2]){
      check(phase,0,value,99,99);
      check(phase,0,99,value,99);
      check(phase,0,99,99,value);
    }
    for(const speed of [99,130,148,227])check(1,value,speed,99,50);
  }
});

test('Local SM83: Defense System FD checks the reserved target before group damage',local,async()=>{
  const {enemyAction,defenseLoss}=await import('../docs/viewer/enemies.mjs');
  const {ram,rom,call,done,blank,select}=await defenseTrial();
  const enemy=enemyRecord(rom,255);
  function knockOut(mask){
    for(let i=0;i<5;i++)if(!(mask&(1<<i))){
      ram[0xd001+i*256]=0;
      ram.set([128,0,0],0xd040+i*256);
    }
  }
  for(const phase of [0,1,2]){
    const state={phase,totals:Array(4).fill(phase?1001:0)};
    for(const seed of [0,1,2,6,15,255]){
      for(let before=1;before<=31;before++){
        ram.set(blank);
        call.restore(select);
        ram[0xcfc0]=phase;
        if(phase){
          ram[0xcfcf]=4;
          ram.fill(1,0xcfcb,0xcfcf);
          for(let i=0;i<4;i++)ram.set([233,3],0xcfc3+i*2);
        }
        if(phase===2)ram.set([136,19],0xd541);
        ram[0xc0a5]=ram[0xc0a6]=seed;
        knockOut(before);
        call(0x4361);
        const action=enemyAction(rom,enemy,seed,{party:before});
        assert.deepEqual([ram[0xd543],ram[0xd545],ram[0xc0a6]],[0xfd,action.target,action.seed]);
        const reserved=ram.slice(),registers=call.save();
        for(let party=before;party;party=(party-1)&before){
          ram.set(reserved);
          call.restore(registers);
          knockOut(party);
          const result=defenseLoss(rom,state,action.target,seed,action.seed,{party});
          assert.throws(()=>call(0x417b),e=>e===done);
          const hp=Array.from({length:5},(_,i)=>ram[0xd041+i*256]+256*ram[0xd042+i*256]);
          assert.deepEqual([hp,ram[0xc0a5],ram[0xc0a6],ram[0xd545]],
            [result.loss.map((n,i)=>party&(1<<i)?999-n:0),result.damageSeed,result.hitSeed,action.target],
            JSON.stringify({phase,seed,before,party}));
        }
      }
    }
  }
});

test('Local SM83: 62EA approach and repeated 8E battles',local,async()=>{
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0x28a1,0x28fd,0x2cbe,
    0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570,0x1535]);
  const battles=[];
  const {ram:r,call,rom}=await routeMachine((pc,r,bank)=>{
    if(pc===0x3844||pc===0x3887)return 0;
    if(skip.has(pc))return 0xc9;
    if(bank===13&&pc===0x4000){
      battles.push(r[0xc7f3]);
      r[0xc763]=r[0xff8b]=0;
      return 0xc9;
    }
  },true,true);
  const base=call.save();
  const pos=()=>[r[0xc2a5]+256*r[0xc2a6],r[0xc42c]+5,r[0xc42d]+4];
  function step(key){
    r[0xff89]=key;
    call(0x1a43);
    r[0xff89]=0;
    for(let i=0;i<16&&r[0xc43d];i++)call(0x1a43);
    assert.equal(r[0xc43d],0);
    call(0x1a43);
  }
  function enter(ref,progress){
    r.fill(0);
    call.restore(base);
    battles.length=0;
    r[0xff88]=r[0x2100]=7;
    r[0xff44]=0x90;
    r.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(r);
    r.set(rom.subarray(0xe6,0xef),0xc0e0);
    r[0xc2a0]=0xe4;
    r[0xc2fc]=progress;
    r.set(ref,0xc442);
    call(0x391d);
    call(0x1a43);
  }
  // Keep 3C93: its tail clears the pending conversation at C442/C443.
  // Suppress random encounters and substitute a normal battle return.
  for(let progress=0;progress<=5;progress++){
    enter([0x2c,6],progress);
    assert.deepEqual(pos(),[0x62ea,40,7]);
    for(let i=0;i<32;i++)step(128);
    assert.deepEqual(pos(),[0x62ea,40,40]);
    assert.equal(r[0xc43d],1);
    step(0); // Let the last movement finish before pressing A.
    for(let i=0;i<=5-progress;i++){
      step(1);
      const count=Math.min(i+1,5-progress);
      assert.deepEqual(battles,Array(count).fill(0x8e));
      assert.deepEqual([...r.slice(0xc442,0xc444)],[255,255]);
      assert.equal(r[0xc2fc]&15,progress+count);
      assert.equal(r[0xd000+41*64+40]>>7,Number(progress+count<5));
      assert.deepEqual(pos(),[0x62ea,40,40]);
    }
    for(let i=0;i<24&&pos()[0]===0x62ea;i++)step(128);
    assert.deepEqual(pos(),[0x630a,6,7]);
  }

  // Explore the opposite entrance, stopping at the map boundary.
  for(const progress of [0,4,5]){
    enter([0xc9,5],progress);
    assert.deepEqual(pos(),[0x62ea,40,57]);
    const seen=new Map();
    function save(){
      const [map,x,y]=pos();
      if(map!==0x62ea)return;
      const key=x+','+y;
      if(!seen.has(key))seen.set(key,[r.slice(),call.save()]);
    }
    save();
    for(const [memory,regs] of seen.values())for(const key of [64,128,16,32]){
      r.set(memory);
      call.restore(regs);
      step(key);
      save();
    }
    assert.deepEqual([...seen.keys()].sort(),['39,55','39,56','39,57','40,55','40,56','40,57','40,58','41,55','41,56','41,57']);
    assert.deepEqual(battles,[]);
  }
});
