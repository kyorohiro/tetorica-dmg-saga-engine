import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {baseline} from '../docs/viewer/maps.mjs';
import {loadLeaderTiles,openingMenuPanels,openingPartyPanel,openingMenuList,lowerMenuTiles,
  partyDetailRows,drawMenuPanel,openingMenuWindow,loadPartyPortraits} from '../docs/reference/field.mjs';
import {openingEquipmentChange} from '../docs/reference/talk.mjs';
import {nativeLeaderTiles} from './talk-helper.mjs';
import {bootSP} from './sm83_stack.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'needs local SaGa2.gb':!existsSync(cpu)?'set TETORICA_SM83 to cpu.js':false};

// Allow enough instructions for boot and the full opening scroll.
async function localCpu(){
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=26000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  return createCpu;
}

test('Local SM83: title, protagonist creation, cancellation and sound selector from joypad input',local,async ctx=>{
  const createCpu=await localCpu();
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const A=1,B=2,select=4,start=8,right=16,left=32,up=64,down=128;
  const chord=B|select|start;
  function run(saved,keys,steps=[],{fast=true,choice=B,typeLetter=false,letters=null,candidate=0,waitOverride=null,partyKeys=null,fieldKeys=null,distinctParty=false,checkpoints=[]}={}){
    const ram=new Uint8Array(65536);
    if(saved)ram.set([0x1b,0xe4],0xa781); // marker only, no save contents
    const read=a=>a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    const requests=[],opening=[];
    const route=[];
    let scrolling=false,line=0,updates=0,returned=false;
    let selectionKey=0,previousName;
    const nameLengths=[],entry=[],mapReads=[];
    let confirmed=false,hero,dialogue=false;
    const names=[],scene=[];
    const refresh=[],dialogueWindows=[],afterText=[];
    let menuScans=0,waitStart,partyPad=0,nameWait=0;
    const choices=[],members=[],departure=[];
    const joypad=()=>255^(ram[0xff00]===0x20?pad>>4:pad&15);
    let expansion,fieldStart,menuSnapshot;
    const walk=[],fieldRoute=[],fieldMenu=[],leaders=[];
    const detail={},snapshots=[];
    function traceOpening(a){
      const pc=word(0xffa2);
      if(names.length===3){
        if(a===0x200 || (a===0x6847 && ram[0x2100]===1))assert.fail('unexpected title reset');
        if(fieldStart!==undefined){
          const t=frames-fieldStart;
          partyPad=fieldKeys[t]??0;
          // After the leader tile copy, plus field waits before and after START.
          if(distinctParty && (a===0x1f54 || (a===0x10 && (t===0 || t===420 || t===fieldKeys.length)))){
            leaders.push({t,map:word(0xc2a5),party:ram.slice(0xc200,0xc2a1),tiles:ram.slice(0x8000,0x8100)});
          }
          if(distinctParty && a===0x505c && ram[0x2100]===1 && fieldMenu.at(-1)?.[1]===0x5000 && !menuSnapshot){
            menuSnapshot={t,work:ram.slice(0xc000,0xe000),video:ram.slice(0x8000,0xa000)};
          }
          if(menuSnapshot && ram[0x2100]===1){
            if(a===0x54fb || a===0x5600)detail.caller??=a;
            if(a===0x5e0d && detail.caller)detail.row??=ram[0xc709];
          }
          if(detail.row!==undefined && a>=0xc200 && a<0xc2a0)detail.address??=a;
          if(detail.row!==undefined && ram[0x2100]===15 && a>=0x6ec0 && a<0x76c0)
            (detail.reads??=[]).push(a);
          if(a===0x3249 || a===0x344b)fieldRoute.push([t,a,ram[0xff89]]);
          if(a===0x31e1 || a===0x31f9 ||
             (ram[0x2100]===1 && (a===0x5000 || a===0x5003 || (a===0x505c && ram[0xff89]===B)))){
            fieldMenu.push([t,a,ram[0xff89],ram[0xff8a],word(0xc7d7)]);
          }
          if(a===0x10){
            if(checkpoints.includes(t)){
              snapshots.push({work:ram.slice(0xc000,0xe000),window:ram.slice(0x9c00,0xa000)});
            }
            walk.push([ram[0xff89],word(0xc2a5),ram[0xc42c]+5,ram[0xc42d]+4,ram[0xc43d],word(0xc442)]);
            if(t===Math.max(18,fieldKeys.length))throw stop;
          }
          // 01:505C is shared with party creation. Only the field script supplies keys now.
          return;
        }
        if(a===0x70c && ram[0x2100]===11){
          if([0x4283,0x4286,0x4289,0x440a,0x4695,0x4696].includes(pc))afterText.push(pc);
          if(pc===0x4289)assert.deepEqual([word(0xc2a5),ram[0xc42c]+5,ram[0xc42d]+4],[0x486b,12,45]);
          if(pc===0x4696){
            assert.deepEqual(ram.slice(0xc200,0xc205),hero);
            for(const base of [0xc220,0xc240,0xc260])members.push([...ram.slice(base,base+5)]);
          }
        }
        if(a===0x70c && members.length){
          const bank=ram[0x2100];
          if((bank===10 && [0x7b19,0x7b27,0x7b2d,0x7ee5].includes(pc)) ||
             (bank===11 && [0x4699,0x46b9,0x46bc,0x46bd].includes(pc))){
            departure.push(pc);
            assert.equal(ram[0xc303]&15,0); // state 1B
            const before=bank===10 || pc<=0x46b9;
            assert.deepEqual([word(0xc2a5),ram[0xc42c]+5,ram[0xc42d]+4],before?[0x489d,22,20]:[0x4833,31,19]);
            if(pc===0x46bd){
              if(!fieldKeys)throw stop;
              fieldStart=frames;
            }
          }
        }
        if(ram[0x2100]!==1)return;
        const slot=ram[0xc709];
        if(a===0x505c){
          // Leave 12 scans idle, then alternate four pressed and four released.
          assert.ok(slot>=1 && slot<=3);
          assert.equal(pc,0x76e8);
          const scan=menuScans++ - 12;
          const keys=distinctParty?[...Array(slot).fill(down),A]:slot===1?partyKeys:[A];
          partyPad=scan>=0 && scan%8<4 ? keys[Math.floor(scan/8)]??0 : 0;
          assert.ok(menuScans<120);
        }
        if(a===0x6145){
          assert.ok(menuScans>12);
          choices.push([slot,ram[0xff8c]]);
          partyPad=0;
          if(ram[0xff8c]!==255)menuScans=0;
        }
        if(a===0x61cf){
          nameWait=4;
          partyPad=ram[0xc7d6]<(distinctParty?slot+1:1)?A:start;
        }
        if(a===0x61d2)partyPad=0;
        return;
      }
      if(names.length===2 && pc===0x417c && [0xcd3,0x333c,0x3368,0x3397,0x68f].includes(a))
        refresh.push(a);
      if(a===0x70c && names.length===2 && [0x4174,0x4175,0x417c,0x417f].includes(pc))
        dialogueWindows.push([pc,ram[0xc764],ram[0xc7de],ram[0xff40]&0x20]);
      if(a===0x70c && names.length===2 && pc>=0x4172 && pc<=0x417c){
        assert.equal(ram[0x2100],11);
        if(pc===0x4172)waitStart=frames;
        const sprites=[0xc000,0xc100].map(base=>ram.slice(base,base+16).some(Boolean));
        scene.push([pc,frames-waitStart,word(0xc2a5),ram[0xc45b],...sprites]);
        if(pc===0x4178){
          assert.deepEqual([ram[0xc42c]+5,ram[0xc42d]+4],[15,31]);
          assert.deepEqual([...ram.slice(0xc316,0xc31a)],[0,0x48,0x60,0x21]);
        }
      }
      if(a===0x100b){
        assert.equal(pc,[0x416b,0x4170,0x417e][names.length]);
        assert.deepEqual([...rom.subarray(0x28000+pc-2,0x28000+pc+1)],[0x20,0x1f,5]);
        expansion={resume:pc+1,reads:[],characters:[],writes:[]};
      }
      if(!expansion)return;
      const {resume,reads,characters,writes}=expansion;
      if(a>=0xc200 && a<=0xc203)reads.push(a);
      if(a===0x1570){
        assert.deepEqual(reads,[0xc200,0xc201,0xc202,0xc203]);
        assert.deepEqual([...ram.slice(0xc785,0xc786+letters)],[...hero.slice(0,letters),0]);
      }
      if(a===0x775)characters.push(pc);
      if(a===0x70c && pc===resume){
        const startAddress=[0x9c45,0x9c47+letters,0x9c41][names.length];
        const glyphs=[...hero.slice(0,letters)];
        assert.deepEqual(characters,glyphs.map((_,i)=>0xc786+i));
        // The third expansion also draws the dialogue window before the name.
        assert.deepEqual(names.length===2?writes.slice(-letters):writes,glyphs.map((v,i)=>[startAddress+i,v]));
        names.push(resume);
        expansion=null;
        if(names.length===3 && !partyKeys)throw stop;
      }
    }
    const word=a=>ram[a]+256*ram[a+1];
    let title=false,entered=false,pad=0,frames=0;
    function write(a,v){
      assert.ok(a>=0x8000 || a===0x2100 || a===0,a.toString(16));
      if(entered && (a===0xffb2 || a===0xffb0))requests.push([a,v]);
      if(expansion && a>=0x9c00 && a<0xa000)expansion.writes.push([a,v]);
      ram[a]=v;
    }
    // One input scan at each wait. Isolate interrupt registers from the menu.
    const poll=createCpu(a=>{
      if(a===0xff00)return joypad();
      if(a===0x176f)return 0xc9; // after reset check, before sprites
      return read(a);
    },write,0xfffe,0,0);
    const stop=Symbol('end of input');
    const pads=steps.flatMap(key=>[0,0,0,key,key,key]);
    const call=createCpu(a=>{
      if(a===0xff00)return joypad(); // 00:016E can also poll outside the wait stub
      if(dialogue){
        if(a===0x4000 && ram[0x2100]===14)return 0xc9; // skip audio
        // The transition after the text waits for both sides of LY=144.
        if(a===0xff44)return names.length===3 && ++line%2?128:150;
        if(waitOverride!==null && a===0x4173 && ram[0x2100]===11)return waitOverride;
        traceOpening(a);
      }
      else if(confirmed){
        if(ram[0x2100]===7 && a>=0x47f8 && a<=0x4806)mapReads.push(a);
        if(a===0xff44)return 0x96; // satisfy LY wait at 00:1F6B
        if([0x2ea,0x19d6,0x1a04,0x391d,0x819,0x70c].includes(a)){
          entry.push(a);
          assert.deepEqual(ram.slice(0xc200,0xc205),hero);
          if(a===0x1a04){
            assert.equal(word(0xc442),0x06fe);
            assert.equal(word(0xc2a5),0x4800);
            assert.deepEqual([ram[0xc42c]+5,ram[0xc42d]+4],[32,32]);
          }
          if(a===0x391d)assert.equal(word(0xc442),1);
          if(a===0x70c){
            assert.deepEqual(mapReads,[0x47f8,0x47f9,0x47fa,0x47fb,0x4800,0x4801,0x4802,0x4803,0x4804,0x4805,0x4806]);
            assert.deepEqual([ram[0x2100],word(0xffa2)],[11,0x415d]);
            dialogue=true;frames=0;
          }
        }
      }
      if(a===0x18)return 0xc9; // DMA
      if(scrolling){
        if(a===0x16e){
          updates++;
          pad=fast?A:0;
        }
        if(a===0x4000 && ram[0x2100]===14)return 0xc9;
        if(a===0xff44){
          const ly=[145,36,40,44,100,104,108][line];
          line=(line+1)%7;
          return ly;
        }
        if(a===0x6958 && ram[0x2100]===1)scrolling=false;
      }
      if(a===0x10){
        if(title){
          if(confirmed){
            pad=nameWait>0?0:partyPad;
            if(nameWait>0)nameWait--;
          }
          // Move right once before each subsequent character.
          else if(letters!==null && selectionKey===A && previousName && ram[0xc7d6]>0 && frames<12)
            pad=frames>=4 && frames<8?right:0;
          else if(candidate && selectionKey===A && !previousName && frames<8*candidate+4)
            pad=frames%8>=4?down:0;
          else if(selectionKey)pad=frames<4?0:selectionKey;
          else if(opening.length && !fast)pad=0;
          else if(entered)pad=pads.shift()??0;
          else pad=keys;
          const limit=dialogue?21000:(keys===A?48+8*candidate:12+steps.length*6);
          if(++frames>limit)throw stop;
        }
        poll(0x1738);
        return 0xc9;
      }
      if(!confirmed && title && keys===A){
        if(a===0x68d3 && ram[0x2100]===1){
          if(returned){ route.push(a); throw stop; }
          opening.push(a);
        }
        if(a===0x70c && opening.length===1) opening.push(ram[0xffa0],ram[0xffa2]+256*ram[0xffa3]);
        if(ram[0x2100]===1 && a===0x68d4){
          opening.push(ram[0xc77e],ram.slice(0xc800,0xcb00).some(v=>v!==255));
        }
        if(ram[0x2100]===1 && a===0x68e6){
          assert.equal(ram[0xff42],0x99);
          for(let row=0;row<32;row++){
            const src=0xc800+20*row, dst=0x9800+32*row;
            assert.deepEqual(ram.slice(dst,dst+20),ram.slice(src,src+20));
          }
          opening.push(a);
          scrolling=true;
        }
        if(ram[0x2100]===1){
          if([0x6958,0x611c,0x6142,0x6145,0x696b,0x6847,0x68a6,0x6157,0x61cf,0x61d2,0x6971].includes(a))
            route.push(a);
          if(a===0x611c){
            assert.equal(ram[0xc709],0);
            if(previousName)assert.deepEqual(ram.slice(0xc200,0xc204),previousName);
          }
          if(a===0x6142){selectionKey=previousName?B:choice;frames=0;}
          if(a===0x6145)assert.equal(ram[0xff8c],selectionKey===B?255:candidate);
          if(a===0x6157){previousName=ram.slice(0xc200,0xc204);selectionKey=0;frames=0;}
          if(a===0x61cf){
            nameLengths.push(ram[0xc7d6]);
            if(letters!==null){
              // Try START on an empty name first, then enter distinct glyphs.
              selectionKey=nameLengths.length===1 || ram[0xc7d6]===letters?start:A;
            }else selectionKey=typeLetter && nameLengths.length===1?A:B;
            frames=0;
          }
          if(a===0x6971 && letters!==null){
            hero=ram.slice(0xc200,0xc205);
            assert.deepEqual([...hero],[...Array.from({length:letters},(_,i)=>0x8a+i),...Array(4-letters).fill(255),0xf0+candidate]);
            confirmed=true;
            frames=0;
          }
          if(a===0x61d2 && selectionKey===start)assert.equal(ram[0xff8c],0xfe);
          if(a===0x61d2 && selectionKey===B)assert.equal(ram[0xff8c],255);
          if(a===0x68a6){returned=true;selectionKey=A;frames=0;}
        }
      }
      if(ram[0x2100]===1){
        if(a===0x68a6)title=true;
        if(a===0x6999 && !entered){
          assert.equal(ram[0xff8c],255);
          assert.equal(ram[0xff89]&chord,chord);
          entered=true;
          assert.equal(ram[0xff9b],Number(saved));
          if(!steps.length)throw stop;
        }
        if(a===0x6a1c)throw stop;
      }
      return read(a);
    },write,bootSP,0,0);
    assert.throws(()=>call(0x200),e=>e===stop);
    assert.ok(title);

    return {entered,requests,opening,route,updates,nameLengths,entry,names,scene,refresh,dialogueWindows,afterText,choices,members,departure,walk,fieldRoute,fieldMenu,leaders,menuSnapshot,detail,snapshots};
  }
  for(const fast of [false,true])for(const [choice,typeLetter] of [[B,false],[A,false],[A,true]]){
    const result=run(false,A,[],{fast,choice,typeLetter});
    assert.deepEqual(result.nameLengths,choice===B?[]:typeLetter?[0,1,0]:[0]);
    assert.deepEqual(result.opening,[0x68d3,4,0x57a2,20,true,0x68e6]);
    assert.equal(result.updates,fast?220:2200);
    const selectCharacter=[0x611c,0x6142,0x6145,0x696b];
    const expected=[0x6958,...selectCharacter];
    if(choice===A){
      expected.push(0x6157);
      for(let i=0;i<result.nameLengths.length;i++) expected.push(0x61cf,0x61d2);
      expected.push(0x6971,...selectCharacter);
    }
    // Return to title, then press A again to enter the opening.
    assert.deepEqual(result.route,[...expected,0x6847,0x68a6,0x68d3]);
  }
  for(let candidate=0;candidate<8;candidate++)for(const letters of [1,2,3,4]){
    const result=run(false,A,[],{choice:A,letters,candidate});
    assert.deepEqual(result.nameLengths,[0,0,...Array.from({length:letters},(_,i)=>i+1)]);
    assert.deepEqual(result.names,[0x416c,0x4171,0x417f]);
    assert.deepEqual(result.refresh,[0xcd3,0x333c,0x3368,0x3397,0x68f]);
    assert.deepEqual(result.dialogueWindows,[
      [0x4174,1,1,32],[0x4175,0,0,0],[0x417c,0,0,0],[0x417f,1,1,32],
    ]);
    assert.deepEqual(result.scene,[
      [0x4172,0,0x4800,1,false,false],
      [0x4174,16,0x4800,1,false,false],
      [0x4175,17,0x4800,1,false,false],
      [0x4178,83,0x486b,1,false,false],
      [0x417b,84,0x486b,0,true,true],
      [0x417c,86,0x486b,0,true,true],
    ]);
    assert.deepEqual(result.entry,[0x2ea,0x19d6,0x1a04,0x391d,0x819,0x70c]);
  }
  const selections=Array.from({length:8},(_,i)=>[Array(i).fill(down),i]);
  for(const [moves,index] of [...selections,[[right],1],[[B],0]]){
    const result=run(false,A,[],{choice:A,letters:1,partyKeys:[...moves,A]});
    assert.deepEqual(result.afterText,[0x4283,0x4286,0x4289,0x440a,0x4695,0x4696]);
    assert.deepEqual(result.departure,[0x7b19,0x7b27,0x7b2d,0x4699,0x46b9,0x46bc,0x46bd]);
    const cancel=moves.includes(B)?[[1,255]]:[];
    assert.deepEqual(result.choices,[...cancel,[1,index],[2,0],[3,0]]);
    assert.deepEqual(result.members,[index,0,0].map(i=>[0x8a,255,255,255,0xf0+i]));
  }
  // Continue from the title without injecting field coordinates or transfer requests.
  const field=fieldKeys=>run(false,A,[],{choice:A,letters:1,partyKeys:[A],fieldKeys});
  const idle=[0,0x4833,31,19,0,0xffff];
  for(const keys of [[],[down]]){
    assert.deepEqual(field(keys).walk,Array(19).fill(idle));
  }
  for(const [key,x,y,move] of [[down,31,20,1],[up,31,18,2],[left,30,19,3],[right,32,19,4]]){
    const {walk,fieldRoute}=field([key,key]);
    assert.deepEqual(fieldRoute.slice(0,4),[[1,0x3249,0],[1,0x344b,0],[2,0x3249,key],[2,0x344b,key]]);
    assert.deepEqual(walk.slice(0,2),[idle,idle]);
    assert.deepEqual(walk[2],[key,0x4833,x,y,move,0xf000+move-1]);
    assert.deepEqual(walk.slice(3,18),Array(15).fill([0,0x4833,x,y,move,0xffff]));
    assert.deepEqual(walk[18],key===up?[0,0x489d,30,25,0,0x0512]:[0,0x4833,x,y,0,0xffff]);
  }
  // Hold down across the north transfer wait and walk back through 06:CF.
  const roundTrip=[up,up,...Array(18).fill(0),...Array(95).fill(down)];
  const back=field(roundTrip);
  assert.deepEqual(back.walk.slice(22,83),Array(61).fill([down,0x489d,30,25,0,0x0512]));
  assert.equal(back.fieldRoute.find(([t])=>t>=18)[0],83);
  assert.deepEqual(back.walk[83],[down,0x489d,30,26,1,0xf000]);
  assert.deepEqual(back.walk[99],[down,0x489d,30,27,1,0xf000]);
  assert.deepEqual(back.walk[115],[down,0x4833,31,19,0,0x06cf]);
  for(const [button,entryPoint,savedSP] of [[start,0x5000,0xcef7],[select,0x5003,0]]){
    // A short menu press during the return transfer is visible but not queued.
    const early=field([...roundTrip,...Array(4).fill(button),...Array(64).fill(0)]);
    assert.equal(early.walk[117][0],button);
    assert.deepEqual(early.fieldMenu,[]);
    assert.deepEqual(early.walk[178],idle);
    for(const [base,press] of [[0,0],[176,176],[176,115]]){
      const keys=Array(base+79).fill(0);
      if(base)keys.splice(0,roundTrip.length,...roundTrip);
      keys.fill(button,press,base+4);
      keys.fill(B,base+40,base+44);
      keys.fill(right,base+51,base+64);
      const {fieldMenu,walk,fieldRoute}=field(keys);
      assert.deepEqual(fieldMenu,[
        ...(button===start?[[base+2,0x31e1,start,start,0]]:[]),
        [base+2,entryPoint,button,button,0],
        [base+42,0x505c,B,0,savedSP],
        [base+51,0x31f9,0,B,savedSP],
      ]);
      assert.deepEqual(walk.slice(base+53,base+63),Array(10).fill([right,...idle.slice(1)]));
      assert.deepEqual(fieldRoute.find(([t])=>t>=base+2),[base+63,0x3249,right]);
      assert.deepEqual(walk[base+63],[right,0x4833,32,19,4,0xf003]);
      assert.deepEqual(walk[base+79],[0,0x4833,32,19,0,0xffff]);
    }
  }
  // Choose F0..F3 at creation, swap each pair via SELECT, then cross both exits.
  const files=new Map([['banks/03.bin',rom.subarray(0xc000,0x10000)],
                       ['banks/0D.bin',rom.subarray(0x34000,0x38000)]]);
  files.set('banks/0B.bin',rom.subarray(11*16384,12*16384));
  files.set('banks/0C.bin',rom.subarray(12*16384,13*16384));
  files.set('banks/0F.bin',rom.subarray(15*16384,16*16384));
  const parties=[],expectedTiles=[];
  for(const [first,last,order] of [[0,1,0xe1],[0,2,0xc6],[0,3,0x27],[1,2,0xd8],[1,3,0x6c],[2,3,0xb4]]){
    const keys=Array(500).fill(0);
    keys.fill(select,0,4);
    const swap=[...Array(first).fill(down),A,...Array(last-first).fill(down),A];
    swap.forEach((button,i)=>keys.fill(button,40+i*8,44+i*8));
    keys.fill(B,200,204);
    keys.splice(240,roundTrip.length,...roundTrip);
    keys.fill(start,420,424);
    keys.fill(B,460,464);
    const {leaders,walk,menuSnapshot}=run(false,A,[],{choice:A,letters:1,partyKeys:[A],fieldKeys:keys,distinctParty:true});
    assert.deepEqual(leaders.map(s=>[s.t,s.map]),[
      [0,0x4833],[223,0x4833],[281,0x489d],[378,0x4833],[420,0x4833],[483,0x4833],[500,0x4833],
    ]);
    assert.deepEqual(walk[420],idle);
    assert.deepEqual(walk[500],idle);
    // The left command list overwrites the first column of the party frame.
    // Compare the finished Window in draw order, including that shared edge.
    const {t,work,video}=menuSnapshot;
    assert.equal(t,454);
    assert.equal(work[0x2a0],order);
    const predicted=new Uint8Array(8192);
    openingMenuWindow(predicted,new Uint8Array(12),12);
    const slots=[0,1,2,3];
    [slots[first],slots[last]]=[slots[last],slots[first]];
    // Check each visible row against its pre-swap record, independently of the renderer.
    const hpTiles=value=>[0xff,0x80+Math.floor(value/10),0x80+value%10];
    for(const [row,slot] of slots.entries()){
      const at=0x1c27+(1+row*2)*32;
      const record=leaders[0].party.subarray(slot*32,slot*32+32);
      assert.equal(record.slice(0,4).filter(b=>b!==0xff).length,slot+1);
      assert.deepEqual(video.slice(at+35,at+39),record.slice(0,4));
      assert.deepEqual([...video.slice(at+7,at+10)],hpTiles(record[7]+256*record[8]));
      assert.deepEqual([...video.slice(at+41,at+44)],hpTiles(record[9]+256*record[10]));
    }
    for(const panel of openingMenuPanels(files,start,work)){
      const party=openingPartyPanel(files,work,panel);
      if(party){
        assert.deepEqual(party.portraits,slots.map(i=>0xf0+i));
        loadPartyPortraits(files,predicted,party);
      }
      const tiles=party?.tiles??openingMenuList(files,panel)?.tiles??lowerMenuTiles(files,work,panel);
      drawMenuPanel(predicted,tiles,panel);
    }
    assert.deepEqual(video.slice(0,512),predicted.slice(0,512));
    for(let y=0;y<18;y++){
      const at=0x1c00+y*32;
      assert.deepEqual(video.slice(at,at+20),predicted.slice(at,at+20),'Window row '+y);
    }
    for(const parent of [0,2])for(const [row,slot] of slots.entries()){
      const input=keys.slice(0,460);
      const pulse=(button,length)=>input.push(button,button,button,...Array(length-3).fill(0));
      for(let i=0;i<parent;i++)pulse(down,10);
      pulse(A,28);
      for(let i=0;i<row;i++)pulse(down,10);
      pulse(A,65);
      const checkpoints=[input.length];
      if(parent===2){
        // Move the first equipped item into the bag, then equip it again.
        for(let pass=0;pass<2;pass++){
          pulse(A,30);
          checkpoints.push(input.length);
          pulse(A,70);
          checkpoints.push(input.length);
        }
      }
      const {detail,snapshots}=run(false,A,[],{choice:A,letters:1,partyKeys:[A],fieldKeys:input,distinctParty:true,checkpoints});
      assert.equal(snapshots.length,checkpoints.length);
      const {window}=snapshots[0];
      const member=0x200+32*slot;
      function checkDetail(view,state,actor=member){
        for(const {x,y,tiles} of partyDetailRows(files,state,actor,parent)){
          const at=y*32+x;
          assert.deepEqual(view.slice(at,at+tiles.length),tiles,'detail '+[order,parent,row,x,y]);
        }
      }
      if(parent===2){
        const original=snapshots[0].work;
        const expected=original.slice();
        const item=expected.slice(member+15,member+17);
        assert.notEqual(item[0],0xff);
        assert.deepEqual([...expected.slice(0x2b9,0x2bb)],[255,255]);
        function checkParty(actual){
          assert.deepEqual(actual.slice(0x200,0x2a1),expected.slice(0x200,0x2a1));
          assert.deepEqual(actual.slice(0x2b9,0x2db),expected.slice(0x2b9,0x2db));
        }
        for(const i of [1,3]){
          const pending=snapshots[i].work,after=snapshots[i+1];
          assert.equal(pending[0x7ca],17);
          checkParty(pending);
          const change=openingEquipmentChange(files,{mode:'inventory',sourceSlot:0},expected,member,0);
          assert.ok(change.accepted);
          for(const {at,bytes} of change.writes)expected.set(bytes,at);
          assert.equal(after.work[0x7ca],8);
          checkParty(after.work);
          // Independently check the untouched records, including formation and companion.
          assert.deepEqual(after.work.slice(0x200,member),original.slice(0x200,member));
          assert.deepEqual(after.work.slice(member+32,0x2a1),original.slice(member+32,0x2a1));
          if(i===1){
            assert.deepEqual(after.work.slice(0x2b9,0x2bb),item);
            assert.deepEqual([...after.work.slice(member+15,member+17)],[255,255]);
          }else checkParty(original);
          checkDetail(after.window,expected);
        }

        // Branch at the first removal by replaying the same inputs from boot.
        input.length=checkpoints[2];
        pulse(B,50);
        const back=input.length;
        pulse(down,10);
        pulse(A,65);
        const next=input.length;
        pulse(A,30);
        pulse(A,70);
        const {snapshots:[party,selected,changed]}=run(false,A,[],{
          choice:A,letters:1,partyKeys:[A],fieldKeys:input,distinctParty:true,
          checkpoints:[back,next,input.length],
        });
        const targetRow=(row+1)%4,target=0x200+32*slots[targetRow];
        assert.deepEqual([party.work[0x7ca],party.work[0x709]],[4,row]);
        assert.deepEqual([selected.work[0x7ca],selected.work[0x709]],[8,targetRow]);
        expected.set(snapshots[2].work);
        checkParty(party.work);
        checkParty(selected.work);
        const displaced=expected.slice(target+15,target+17);
        const transfer=openingEquipmentChange(files,{mode:'inventory',sourceSlot:0},expected,target,0);
        assert.ok(transfer.accepted);
        for(const {at,bytes} of transfer.writes)expected.set(bytes,at);
        checkParty(changed.work);
        assert.deepEqual(changed.work.slice(target+15,target+17),item);
        assert.deepEqual(changed.work.slice(0x2b9,0x2bb),displaced);
        assert.deepEqual(changed.work.slice(member,member+32),snapshots[2].work.slice(member,member+32));
        assert.deepEqual([changed.work[0x7ca],changed.work[0x709]],[8,targetRow]);
        checkDetail(changed.window,expected,target);
      }
      const namePC=0x6ec0+8*leaders[0].party[slot*32+4];
      assert.deepEqual(detail,{caller:parent===0?0x54fb:0x5600,row,address:0xc000+member+11,
        reads:Array.from({length:parent===2?24:8},(_,i)=>namePC+i%8)});
      assert.deepEqual(window.slice(67,71),leaders[0].party.slice(32*slot,32*slot+4));
      checkDetail(window,work);
    }
    for(const {t,party,tiles} of leaders){
      assert.deepEqual([0,1,2,3].map(i=>party[32*i+4]),[0xf0,0xf1,0xf2,0xf3]);
      assert.equal(party[0xa0],t===0?0xe4:order);
      const slot=t===0 || first!==0?0:last;
      const ram=new Uint8Array(8192),model=new Uint8Array(256);
      ram.set(party,0x200);
      assert.deepEqual(loadLeaderTiles(ram,files,model),{slot,id:0xf0+slot,image:slot});
      assert.deepEqual(model,tiles);
      parties.push(party);
      expectedTiles.push(Buffer.from([slot+1,...tiles]));
    }
  }
  assert.deepEqual(nativeLeaderTiles(ctx,files,parties),Buffer.concat(expectedTiles));
  for(const waitOverride of [1,2]){
    const result=run(false,A,[],{choice:A,letters:4,waitOverride});
    assert.equal(result.scene[1][1],2*waitOverride);
    assert.equal(result.names.length,3);
  }
  for(const saved of [false,true]){
    for(let keys=0;keys<=chord;keys+=2)
      assert.equal(run(saved,keys).entered,keys===chord);
    assert.deepEqual(run(saved,chord,[left,down,left,left,A]).requests,[[0xffb2,saved?2:1],[0xffb0,saved?1:2]]);
    assert.deepEqual(run(saved,chord,[right,up,right,A]).requests,[[0xffb2,57],[0xffb0,19]]);
  }
});

test('Local SM83: opening scroll waits, palette bands and first character selection',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const createCpu=await localCpu();
  const stop=Symbol('character selection');
  function scroll(keys,scan=false){
    const ram=new Uint8Array(65536);
    ram[0x2100]=ram[0xff88]=1;
    ram[0xff42]=0x99;
    ram[0xc709]=0xff;
    let frame=0,line=0,active=false;
    const steps=[],bands=[],path=[];
    const lines=[145,36,40,44,100,104,108];
    const call=createCpu(a=>{
      if(a===0x10 || a===0x18) return 0xc9;
      if(a===0x16e){
        assert.equal(line,0);
        active=true;
        frame++;
        if(scan) return rom[a];
        ram[0xff89]=keys(frame);
        return 0xc9;
      }
      if(scan && active){
        if(a===0x4000 && ram[0x2100]===14) return 0xc9; // skip audio
        if(a===0xff00) return 255^(ram[a]===0x20?keys(frame)>>4:keys(frame)&15);
      }
      if(active && a===0xff44){
        const ly=lines[line];
        line=(line+1)%lines.length;
        return ly;
      }
      if(ram[0x2100]===1){
        if(a===0x6958){
          assert.equal(ram[0xff42],0x74);
          assert.equal(line,1);
          active=false;
        }
        if([0x6958,0x6787,0x6a41,0x5f0e,0x611c].includes(a)) path.push(a);
        if(a===0x611c) throw stop;
      }
      return a<0x4000?rom[a]:a<0x8000?rom[(ram[0x2100]-1)*0x4000+a]:ram[a];
    },(a,v)=>{
      assert.ok(a>=0x8000 || a===0x2100 || a===0);
      if(active && a===0xff42) steps.push([frame,v]);
      if(active && a===0xff47) bands.push([frame,lines[(line+6)%7],v]);
      ram[a]=v;
    },bootSP,0,0);
    assert.throws(()=>call(0x68e6),e=>e===stop);
    assert.deepEqual(path,[0x6958,0x6787,0x6a41,0x5f0e,0x611c]);
    assert.deepEqual([ram[0xff42],ram[0xc709]],[0,0]);
    assert.equal(steps.length,219);
    steps.forEach(([,y],i)=>assert.equal(y,(0x9a+i)&255));
    assert.equal(bands.length,6*(frame-1));
    bands.forEach(([f,y,v],i)=>{
      assert.equal(f,1+Math.floor(i/6));
      assert.equal(y,lines[1+i%6]);
      assert.equal(v,[0x40,0x81,0xd2,0x81,0x40,0][i%6]);
    });
    return {frame,steps};
  }
  assert.equal(scroll(()=>0).frame,2200);
  assert.equal(scroll(()=>2).frame,2200);
  assert.equal(scroll(()=>1).frame,220);
  const tap=scroll(f=>f===4?1:0);
  assert.deepEqual(tap.steps.slice(0,2),[[4,0x9a],[14,0x9b]]);
  assert.equal(tap.frame,2194);
  // With cleared input history, the joypad scan filters a single A sample.
  const held=scroll(()=>1,true);
  assert.equal(held.steps[0][0],2);
  assert.equal(held.frame,221);
  assert.equal(scroll(f=>f===4?1:0,true).frame,2200);
  const brief=scroll(f=>f>=4 && f<=6?1:0,true);
  assert.deepEqual(brief.steps.slice(0,3),[[5,0x9a],[6,0x9b],[16,0x9c]]);
  assert.equal(brief.frame,2186);
});
