import {importProject} from '../docs/reference/project.mjs';
import {feedSecond} from './route_teleport.mjs';
import {buyDoor} from './route_shop.mjs';
import {visitInns} from './route_inns.mjs';
import {checkFifth,toSouthEntrance,throughTower,toApollo} from './route_goddess.mjs';
import {route40} from './route_40.mjs';
import {route42} from './route_42.mjs';
import {route48} from './route_48.mjs';
import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {route08} from './route_08.mjs';
import {raceControl,raceTo67} from './route_race67.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {raceMaps} from '../docs/viewer/race.mjs';
import {baseline} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 で秘宝36個からレース4枠を経て女神加入までと終幕後の再起動を確認',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const control=raceControl(ram);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const battles=[];
  let feedAtBattle=false;
  let terrain,fieldKeys;
  const calls=[],partyChanges=[];
  const state11=[],relicChanges=[];
  const gates=[], gateCells=[[57,37],[44,6],[6,20],[24,20]];
  const actors=[[58,35],[45,5],[5,21],[25,20]];
  const reset=new Error('startup cleared work RAM');
  let pendingStage,ending=false;
  const startup=[];
  const progressAt=stage=>(ram[0xc300+(stage>>1)]>>(stage%2?0:4))&15;
  const call=createCpu(a=>{
    if(ending){
      if(a===0x200 || a===0x23b) startup.push([a,ram[0xc354],ram[0xc2fe]&15]);
      if(a===0x23b) throw reset;
      // travel_lock と同じく終幕の移動待ちだけを短縮する。
      if(a>=0x38da && a<=0x38dc) return [0xc3,0x10,0x39][a-0x38da];
      if(a===0xff44) return 144;
      if(a>=0xe000 && a<0xfe00) a-=0x2000;
    }
    if(ram[0xc2fe]&15){
      if(a===0x1a43 || a===0x3039 || a===0x31e1 ||
         (ram[0x2100]===1 && (a===0x5471 || a===0x6686 || a===0x67b6)))
        assert.fail('state 11 reached field/menu at '+a.toString(16));
    }
    if(pendingStage!==undefined && (a===0x3039 || a===0x1a43)){
      assert.equal(progressAt(pendingStage),2,'first field poll after race battle '+pendingStage);
      pendingStage=undefined;
    }
    const gate=a===0x391d && ram[0xc443]===1 && ram[0xc442]>=0xc9 && ram[0xc442]<=0xcc;
    if(gate || a===0xede){
      const stage=raceMaps.indexOf(map());
      if(stage>=0){
        const [x,y]=actors[stage];
        const progress=progressAt(stage);
        const occupied=ram[0xd000+64*y+x]>>7;
        assert.deepEqual(position(),gateCells[stage]);
        if(gate)assert.equal(ram[0xc442],0xc9+stage);
        if(!gate)pendingStage=stage;
        gates.push([stage,progress,occupied]);
      }
    }
    if(a===0x3fbf || a===0x3fcd || a===0x3fd0 || a===0x3ff6)
      relicChanges.push([calls.at(-1),a,ram[0xc2d9]]);
    const override=control.read(a);
    if(override!==undefined)return override;
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x190f){
      battles.push(ram[0xc7f3]);
      if(feedAtBattle){
        assert.equal(ram[0xc7f3],2);
        feedSecond(createCpu,rom,ram,ram[0xc7f3]);
        feedAtBattle=false;
      }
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
      // 戦闘後の会話表を通常時に戻す。
      ram[0xff89]=fieldKeys;
      assert.equal(ram[0xff8b],0);
    }
    if(a===0x1ad9 || (a===0x391d && ram[0xc443]<=1)) calls.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc442]+256*ram[0xc443]);
    if(a===0x1ad9) transfers.push(256*ram[0xc443]+ram[0xc442]);
    if(a===0x391d && events.at(-1)===0x1e8) ending=true;
    if(skip.has(a) || a===0x28a1 || (control.skipDialogue && dialogue.has(a))) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    if(ending && a>=0xe000 && a<0xfe00) a-=0x2000;
    assert.ok(a>=0xc000 || a===0x2100 || (ending && a>=0x8000));
    if((a===0xc284 || a===0xc2f6) && v!==ram[a]) partyChanges.push([calls.at(-1),a,v]);
    // State 10 shares this byte. Only record changes in the low nibble.
    if(a===0xc2fe && ((ram[a]^v)&15))state11.push([calls.at(-1),v&15]);
    ram[a]=v;
  },bootSP,0,0);
  // 00:0201 sets SP. Starting at FFFE lets nested calls overwrite scroll state FFC2.
  assert.equal(rom[0x201],0x31);
  assert.equal(rom.readUInt16LE(0x202),bootSP);
  const initial=call.save();
  function step(key){
    ram[0xff89]=key;
    call(0x1a43);
    ram[0xff89]=0;
    for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
    call(0x1a43);
  }
  function walk(path){
    for(const k of path) step({U:64,D:128,L:32,R:16,A:1}[k]);
  }
  const location=()=>[map(),...position()];
  const at=(id,x,y)=>assert.deepEqual(location(),[id,x,y]);
  // 01:E7 の前後で同じ座標から探索。履歴が違う同一座標は初回だけ展開する。
  function surveyPassage(open){
    const seen=new Map(),passage=[],links=new Set();
    let sideCells=0;
    const save=()=>({memory:ram.slice(),cpu:call.save()});
    const restore=snapshot=>{
      ram.set(snapshot.memory);
      call.restore(snapshot.cpu);
    };
    const logs=[calls,events,transfers,battles,partyChanges,state11,relicChanges];
    const lengths=logs.map(log=>log.length);
    const start=save();
    const add=()=>{
      assert.ok(map()===0x634c || map()===0x6330);
      assert.equal(ram[0xc43d],0);
      const key=location().join(',');
      if(seen.has(key)) return;
      if(map()===0x6330) sideCells++;
      seen.set(key,save());
    };
    add();
    for(const snapshot of seen.values()) for(const key of 'UDLR'){
      restore(snapshot);
      const from=location(),offset=calls.length;
      walk(key);
      step(0);
      // 転送中の一時座標は次の探索起点にしない。
      for(let i=0;i<100 && ram[0xc43d] && map()!==0x6233;i++) step(0);
      assert.equal(ram[0xc2fc],open?0x4a:0x49);
      const actions=calls.slice(offset);
      if(actions.includes(0x100) || map()===0x6233){
        passage.push([...from,key].join(','));
        assert.deepEqual(actions,open?[4,0x5b2,0x6bf]:[0x100]);
        if(open) at(0x6233,32,40);
        else assert.deepEqual(location(),from);
      }
      if(map()===0x6233) continue;
      if(map()!==from[0]){
        assert.deepEqual(actions,map()===0x6330?[0x91]:[0x90]);
        links.add(actions[0]);
      }
      add();
    }
    assert.deepEqual(links,new Set([0x90,0x91]));
    assert.deepEqual(passage.sort(),[[21,18,'L'],[20,19,'U'],[19,18,'R']]
      .map(row=>[0x634c,...row].join(',')).sort());
    assert.equal(seen.size,483);
    assert.equal(sideCells,10);
    assert.equal(battles.length,lengths[3]);
    restore(start);
    logs.forEach((log,i)=>{log.length=lengths[i];});
    return new Set(seen.keys());
  }
  // [箱, 01:9F の回数, 乗り物枠 (null は門で停止), 門直前の総数]
  const cases=[[[],0,null,57],[[],1,null,58],[[4],0,null,58],[[7],0,null,58],[[],3,0,59]];
  for(const i of [0,1,2,3]){
    cases.push([[],2,i,59],[[4],1,i,59],[[7],1,i,59],[[4,7],0,i,59]);
  }
  cases.push([[],3,0,59,true]); // same route with the shop detour
  for(const [chests,talks,i,total,shop=false] of cases){
    ending=false;startup.length=0;
    ram.fill(0);ram[0xff44]=0x90;ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    call.restore(initial);
    battles.length=events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=0xe4;
    ram[0xc2fd]=0xff;
    const inventory=counts=>new Uint8Array([counts.reduce((a,b)=>a+b),...counts.flatMap((n,id)=>[n,n?rom[0x33f80+id]:0])]);
    ram.fill(255,0xc2b9,0xc2d9);
    ram.set(inventory([4,4,5,4,4,4,5,4,0,0,1,0,0,1]),0xc2d9);
    if(shop){
      ram.fill(255,0xc20f,0xc21f);
      const {files}=await importProject(new Blob([rom]));
      const formations=[...files].filter(([path])=>path.startsWith('formations/'));
      assert.equal(formations.length,256);
      assert.ok(formations.every(([,f])=>f.groups.every(g=>g.enemy!==0x2c)));
      assert.ok(files.get('battles/4F06.json').slots.some(s=>s.formation===0x2a && s.weight>0));
      assert.deepEqual(files.get('formations/02.json').maps,[0x5fc9]);
      ram.set([0xf5,2],0xc224);
      ram.fill(255,0xc22f,0xc23f);
      feedSecond(createCpu,rom,ram,0x2a);
      ram.set([0x70,0x17,0],0xc2a2); // 6000 before purchase
    }else ram.set([232,3],0xc2a2);
    ram[0xc0a9]=38;
    control.skipDialogue=true;
    calls.length=partyChanges.length=state11.length=0;
    dialogue.add(0x2d00);
    route40({ram,call,events,inventory});
    assert.deepEqual(battles,[9,0x89,10,0x8a]);
    assert.equal(ram[0xc2f9],0x80);
    assert.equal(ram[0xc2d9],40);
    battles.length=events.length=transfers.length=0;
    route42({ram,call,events,battles,transfers,inventory,after40:true});
    assert.equal(ram[0xc2f9],0x86);
    assert.deepEqual(partyChanges,[[0x193,0xc2f6,0x60],[0x193,0xc284,0xe6],[9,0xc2f6,0],[9,0xc2f6,0x70],[9,0xc284,0xe7],[9,0xc2f6,0]]);
    dialogue.delete(0x2d00);
    route48({ram,call,after42:true});
    assert.deepEqual(ram.slice(0xc2d9,0xc2f6),inventory([6,6,6,6,5,6,6,5,0,0,1,0,0,1]));
    route08({ram,call,talks,after48:true,chests});
    assert.deepEqual(battles,[0x88,8,3]);
    const zero=total-49-chests.length;
    const checkInventory=(race,n)=>assert.deepEqual(ram.slice(0xc2d9,0xc2f6),
      inventory([zero,...race,n-Number(!chests.includes(4)),n,n,n-Number(!chests.includes(7)),0,1,1,0,0,1]));
    checkInventory([7,7,6],7);
    battles.length=events.length=transfers.length=0;
    walk('U');
    const temporary=id=>[[id,1],[id,0]];
    assert.deepEqual(state11,[
      ...temporary(0x1b6),...Array(6).fill(temporary(0x30)).flat(),...temporary(0x36)
    ]);
    assert.equal(ram[0xc2fe]&15,0);
    state11.length=0;
    if(i===null){
      at(0x559f,40,2);
      assert.deepEqual(events,[0x4a]);
      assert.deepEqual(transfers,[]);
      assert.equal(ram[0xc2d9],total);
      continue;
    }
    gates.length=0;
    raceTo67({ram,call,walk,at,events,transfers,calls,battles,control,i,initialMoney:shop?6000:1000,checkInventory});
    assert.equal(pendingStage,undefined);
    walk('RDRDDRDRRRR');
    at(0x5f09,32,2);
    assert.equal(transfers.at(-1),0x685);
    assert.deepEqual(state11,[...temporary(0x1c2+i),[0x77,1],[0x77,2],[0x77,0]]);
    assert.equal(ram[0xc2fe]&15,0);
    // Enter on terrain, then the actor appears before opcode 09 only on combat routes.
    assert.deepEqual(gates,raceMaps.flatMap((_,stage)=>stage<i
      ? [[stage,0,0]] : [[stage,0,0],[stage,1,1]]));
    assert.deepEqual(partyChanges.slice(6),[
      [0x1d8,0xc2f6,0x80],[0x1d8,0xc284,0xe8],[0x1d5,0xc2f6,0],
      [0x77,0xc2f6,0x80],[0x41,0xc2f6,0],[0x78,0xc2f6,0x90],
      [0x78,0xc284,0xe9],[0x1d4,0xc2f6,0],
    ]);
    const south=()=>{
      const id=map();
      for(let frame=0;frame<1200 && map()===id;frame++){
        const y=position()[1];
        ram[0xff89]=(y>=7 && y<=58)||y===63?0:128;
        call(0x1a43);
      }
      ram[0xff89]=0;call(0x1a43);
    };
    // Separate threshold probe. Restore the untouched route before going south.
    if(talks===3){
      const here=ram.slice(),cpuState=call.save();
      walk('DDRRRRRRURUR');
      at(0x5f09,40,2);
      const gateRam=ram.slice(),gateCpu=call.save();
      for(let n=0;n<256;n++){
        ram.set(gateRam);call.restore(gateCpu);
        ram[0xc2d9]=n;
        calls.length=0;
        walk('U');
        assert.deepEqual(calls,n<68?[0x35]:[0x35,0x688]);
        if(n<68)at(0x5f09,40,2);
        else at(0x61fe,15,36);
        assert.equal(ram[0xc2fe],0);
      }
      ram.set(here);call.restore(cpuState);
    }
    calls.length=state11.length=battles.length=0;
    south();
    at(0x5efc,26,9);
    walk('D'.repeat(18));
    at(0x63b1,4,2);
    assert.deepEqual([ram[0xc2d9],ram[0xc302]>>4],[67,11]);
    walk('DDDA');
    at(0x63b1,4,5);
    assert.deepEqual([ram[0xc2d9],ram[0xc302]>>4],[68,12]);
    assert.deepEqual(state11,temporary(0x5e));
    walk('U'.repeat(22));
    at(0x5f09,32,61);
    walk('U'.repeat(55)+'RRRRRRURURU');
    at(0x61fe,15,36);
    walk('DRDDDRDR');
    at(0x5f37,32,2);
    south();
    at(0x5f24,4,11);
    assert.deepEqual(calls,[4,4,0x32,0x9b,0x683,0x31,0x500,0xa9,0x5e,0xa9,0x501,0x31,
      0x586,0x32,4,4,0x35,0x688,0x689,4,4,0x32,0x9c,0x686]);
    for(const [path,id,x,y,...expected] of [
      ['RRRRRRDDDRRRRRRRRRRRRRRRRU',0x5f48,8,12,0x690,0x54],
      ['UURRRUUUUUUURRUU',0x5f67,17,5,0x694],
      ['UULLDLLLLLLLLLLDDDDDDLLLUU',0x5f7a,1,11,0x698],
      ['UURRDDRRRRRRRRRRRRRRRRRRUU',0x5f85,18,11,0x69c],
      ['UULLDDLLLLLLLLLUUUUULLLLUULUU',0x5f98,2,5,0x6a0],
      ['UURRRRRRRRRRRRRDDDDDDLLLLLLLLUULLDDLDDDLLLUU',0x5fab,1,11,0x6e9],
      ['UUUUUUURRRRRURRRRRRRRRRDRRRRRRRDDDDDDDLLULLDDLLLUU',0x5fbe,2,22,0x6eb],
      ['UUURUUUUUUUUUUUUUURRRRRRRRRDDDDDDDDDDRDDDDLLLUUUUUUULLU',0x5fc9,21,37,0x6a3],
    ]){
      calls.length=0;
      walk(path);
      at(id,x,y);
      assert.deepEqual(calls,expected);
    }
    assert.deepEqual(battles,[]);
    assert.deepEqual(state11,temporary(0x5e));
    assert.deepEqual([ram[0xc2d9],ram[0xc302]>>4,ram[0xc2fe]],[68,12,0]);
    calls.length=0;
    walk('UUUUUUUU');
    at(0x5fc9,21,29);
    feedAtBattle=shop;
    walk('A');
    assert.deepEqual(calls,[0x84]);
    assert.deepEqual(battles,[2]);
    assert.deepEqual(state11,temporary(0x5e));
    assert.deepEqual([ram[0xc2d9],ram[0xc302]>>4,ram[0xc2fe],ram[0xc2fb]&15],[76,13,0,1]);

    relicChanges.length=partyChanges.length=calls.length=0;
    toSouthEntrance({location,ram,call,walk});
    assert.deepEqual([ram[0xc2fc],ram[0xc2fd],ram[0xc2d9]],[0,0xe3,76]);
    walk('UUUUU');
    at(0x5ff9,30,12);
    assert.equal(ram[0xc2d9],0);
    checkFifth(rom,ram,10);
    call(0x1a43);
    throughTower({location,ram,call,walk,calls,battles,skipChest:false});
    at(0x5ff9,32,27);
    if(shop){
      walk('LLLLUUULLLUUUUU');
      at(0x6174,24,23);
      assert.equal(ram[0xc302]>>4,14);
      walk('UUUUUULLLUUUULLLLU');
      at(0x61a5,26,31);
      walk('UL');
      at(0x61a5,25,30);
      buyDoor(createCpu,rom,ram);
      walk('RDDDDRRRRDDDDRRDDDDDDD');
      at(0x5ff9,25,20);
      walk('RRRRRUUUUUUUUR');
    }else walk('LL'+'U'.repeat(15)+'R');
    at(0x6010,23,31);
    walk('RRRRRRRRRUU');
    at(0x6010,32,29);
    walk('A');
    toApollo({location,ram,call,walk});
    // Only the direct route supplies both items. The detour keeps the purchased Door and learned Teleport.
    if(talks===3){
      if(!shop) ram.set([0x77,rom[0x33e80+0x77]],0xc20f); // control without the town visit
      assert.deepEqual([...ram.slice(0xc20f,0xc211)],[0x77,3]);
      if(shop) assert.deepEqual([ram[0xc224],ram[0xc239],ram[0xc23a]],[0x35,0xf3,30]);
      else ram.set([0xf3,rom[0x33e80+0xf3]],0xc22f);
    }
    walk('UA');
    assert.deepEqual([ram[0xc2fc],ram[0xc2d9]],[0x42,78]);
    walk('RA');
    assert.deepEqual([ram[0xc2fc],ram[0xc2d9]],[0x43,0]);
    walk('UA');
    at(0x6233,32,13);
    assert.deepEqual(calls,[0x31,...(shop?[0x55,0x6c9,0x6ff,0x6c7]:[]),0x31,0x6ba,0x4d,0x6aa,0x32,4,4,0x9e,0x5c,0x8e,0x8f,0x1e6]);
    assert.deepEqual(battles,[2,1,0x81,0x80]);
    assert.deepEqual(relicChanges,[
      [0x85,0x3fbf,76],[0x85,0x3fcd,0],[0x8e,0x3fd0,1],
      [0x8e,0x3ff6,78],[0x8f,0x3fbf,78],[0x8f,0x3fcd,0]
    ]);
    assert.deepEqual(state11,[...temporary(0x5e),...temporary(0x85),...temporary(0x1e6)]);
    assert.deepEqual(partyChanges,[
      [0x85,0xc2f6,0xa0],[0x85,0xc284,0xea],[0x8e,0xc2f6,0],
      [0x1e6,0xc2f6,0xb0],[0x1e6,0xc284,0xeb]
    ]);
    assert.deepEqual([ram[0xc2fc],ram[0xc302]>>4,ram[0xc2fe]&15],[0x44,shop?15:14,0]);
    checkFifth(rom,ram,11);
    if(talks===3){
      visitInns(createCpu,rom,ram,shop?5:0);
      if(shop) continue;
      const before=ram.slice(),regs=call.save(),offset=calls.length;
      const transferCount=transfers.length;
      walk('D'.repeat(7)+'LLLLLL'+'D'.repeat(17)+'RRR'+'D'.repeat(12)+'RRDDD');
      assert.deepEqual(calls.slice(offset),[0x6c4]);
      at(0x61fe,32,34);
      checkFifth(rom,ram,11);
      ram.set(before);call.restore(regs);
      transfers.length=transferCount;
    }

    calls.length=0;
    walk('UUU');
    walk('D'.repeat(52*4+32));
    step(0);
    at(0x62ea,40,40);
    walk('A');
    assert.equal(ram[0xc2fc],0x45);
    for(let n=0;n<24 && map()===0x62ea;n++) walk('D');
    at(0x630a,6,7);
    walk('D'.repeat(52*2+49));
    at(0x6330,50,56);
    walk('ADDDD');
    at(0x634c,54,58);
    assert.deepEqual(calls,[0x64c,0x636,0x633,0x62f,0x62c,0x1b8,0x5fc,0x5bf,0x5bb,0x3e,0x90]);
    assert.deepEqual([ram[0xc2fc],ram[0xc354]],[0x46,0]);
    calls.length=0;
    walk('L'.repeat(9)+'U'.repeat(6)+'L'.repeat(21)+'U'.repeat(14));
    walk('R'.repeat(8)+'U'.repeat(11)+'L'.repeat(7)+'U'.repeat(10)+'R'.repeat(7)+'UUUUU');
    at(0x634c,32,12);
    const beforeChoice=ram.slice(),cpuBeforeChoice=call.save();
    const toPassage='D'.repeat(10)+'L'.repeat(7)+'DDDLLLLLU';
    const attempt=answer=>{
      control.entering=true;
      control.answer=answer;
      walk('U');
      control.entering=false;
      control.answer=0;
    };
    // 同じ入口から二択と戦後の会話を独立に比較。分岐内では復元しない。
    for(const decline of [false,true]) for(const detour of [false,true]){
      ram.set(beforeChoice);
      call.restore(cpuBeforeChoice);
      ending=false;
      startup.length=calls.length=events.length=0;
      battles.length=6;
      if(decline){
        attempt(1);
        at(0x634c,32,12);
        assert.deepEqual(calls,[0x42]);
        assert.equal(battles.length,6);
        assert.deepEqual([ram[0xc2fc],ram[0xc2f6],ram[0xc354]],[0x46,0xb0,0]);
        calls.length=0;
      }
      attempt(0);
      at(0x634c,31,9);
      assert.deepEqual(battles.slice(4),[0x8e,0x8f,0]);
      assert.deepEqual([ram[0xc2fc],ram[0xc2f6],ram[0xc354]],[0x49,0,255]);
      walk('RUU');
      at(0x634c,32,7);
      assert.deepEqual(calls,[0x42]);
      assert.equal(ram[0xd494],0xc3); // (20,18) に配置あり
      calls.length=0;
      if(detour){
        walk(toPassage);
        at(0x634c,20,19);
        walk('UA');
        at(0x634c,20,19);
        assert.deepEqual(calls,[0x42,0x100,0x100]);
        assert.deepEqual([ram[0xc2fc],ram[0xd494],ram[0xc354]],[0x49,0xc3,255]);
        walk('DRRRRRUUU'+'R'.repeat(7)+'U'.repeat(10));
        at(0x634c,32,7);
        assert.equal(battles.length,7);
        calls.length=0;
      }
      const survey=talks===3 && !decline && !detour;
      const closedCells=survey && surveyPassage(false);
      walk('A');
      if(survey) assert.deepEqual(surveyPassage(true),closedCells);
      assert.deepEqual([ram[0xc2fc],ram[0xd494]],[0x4a,0x43]);
      walk(toPassage);
      at(0x634c,20,19);
      walk('U'.repeat(75));
      at(0x634c,5,0);
      walk('U');
      at(0x6233,32,40);
      walk('U'.repeat(15));
      at(0x6233,32,26);
      assert.deepEqual(calls,[0x1e7,0x42,4,0x5b2,0x6bf,4]);
      assert.equal(ram[0xc354],255);
      assert.throws(()=>walk('A'),e=>e===reset);
      assert.equal(events.at(-1),0x1e8);
      assert.deepEqual(startup,[[0x200,255,3],[0x23b,0,0]]);
    }
  }
});
