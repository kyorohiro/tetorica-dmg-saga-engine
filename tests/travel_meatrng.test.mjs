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

test('07:5F24 肉の受取・辞退後の乱数位置と次戦の行動順',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8').replace('budget=100000;', 'budget=3000000;');
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const r=new Uint8Array(65536);
  // Same movement loop and video stubs as returnMap in item_runtime.
  const skip=new Set([0x1a6f,0x3249,0x212c,0x2178,0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,
    0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,0x2104,0x2155,0x29e2]);
  const end=Error('次戦のメニュー後の行動列終了');
  const position=()=>[r[0xc42c]+5,r[0xc42d]+4];
  const checks=[],turns=[],events=[],fieldWrites=[],groups=[];
  const word=a=>r[a]+256*r[a+1];
  const money=()=>word(0xc2a2)+65536*r[0xc2a4];
  const counts=[0,0,0,0];
  const form=()=>[r[0xc204],word(0xc207),word(0xc209),...r.slice(0xc20f,0xc213)];
  const original=[0x6f,188,188,0x8c,4,0xb5,2];
  const transformed={
    0x92:[0xb1,528,528,0x95,15,0xb6,15],
    0x25:[0x34,324,324,0x8e,30,0xd3,15]
  };
  const modes=[[],[0,0,0],[0,0,0],[0,0,0]];
  const nextTurns=[],orders=[],firstSkips=[],secondSkips=[[],[],[]];
  const skipHistory=[], zeroAt=[];
  const allyHP=()=>Array.from({length:5},(_,slot)=>word(0xd041+256*slot));
  const chainsaws={},boundaries=[];
  let probe,draw,flag;
  const probeResults=[];
  let hp,trace,comparison,override;
  let nextMenu,reference,firstMenu;
  let control,expected;
  let seed,consumed,before,menu,accept,party,afterGrowth,meat,input,reward;
  const call=createCpu(pc=>{
    if(skip.has(pc)||pc===0x2cbe||pc===0x28fd||pc===0x18) return 0xc9;
    const bank=r[0x2100];
    if(bank===12 && trace && pc===0x5232 && probe && r[0xd802]===4){
      r[0xd60e]=probe.power;
      r[0xd011]=37;
      r[0xd02d]=probe.mask;
    }
    if(bank===12 && trace && pc===0x56b7){
      const base=0xd000+256*r[0xcf15];
      assert.deepEqual([r[0xcf13],r[0xcf12],r[0xcfaa],r[0xcfa5],r[0xcf24],r[0xcf25]],
        [0x4a,6,r[0xd60e],r[base+0x11],50,10]);
      if(probe) r[0xcf24]=1;
      else assert.equal(r[0xcfaa],51);
      flag=r[base+0x2d];
      draw=null;
    }
    if(bank===12 && trace && pc===0x56e7 && draw===null){
      assert.equal(r[0xcfb0],0);
      draw=(r[0xc0a6]+1)&255;
    }
    if(bank===12 && trace && r[0xcf13]===0x4a && (pc===0x5700 || pc===0x56f1)){
      assert.equal(r[0xc0a6],draw);
      const roll=rom[0x3c000+draw]%101;
      assert.equal(pc,roll<=r[0xcf24]+r[0xcfaa]?0x5700:0x56f1);
      if(probe) assert.equal(roll,47);
      if(pc===0x56f1){
        assert.ok(probe);
        probeResults.push(null);
        throw end;
      }
    }
    if(bank===12 && trace && pc===0x570a) assert.equal(word(0xcf74),r[0xcf25]+r[0xcfaa]);
    if(bank===12 && trace && pc===0x5710 && !comparison){
      assert.equal(r[0xcf13],0x4a);
      assert.equal(r[0xcfa6],flag);
      assert.equal(word(0xcf74),(r[0xcf25]+r[0xcfaa])>>((flag>>1)&1));
      if(probe){
        probeResults.push([word(0xcf74),r[0xcfa5]]);
        throw end;
      }
      if(override!==undefined){
        assert.deepEqual([r[0xcf15],word(0xcf74),r[0xcfa5],hp[0]],[0,61,36,324]);
        r[0xcfa5]=override;
      }
      comparison={slot:r[0xcf15],left:word(0xcf74),right:r[0xcfa5]};
    }
    if(bank===12 && comparison && (pc===0x5718 || pc===0x5727)){
      assert.equal(pc,comparison.left>comparison.right?0x5727:0x5718);
      comparison.branch=pc;
    }
    if(bank===12 && trace && (pc===0x694e || pc===0x5744 || pc===0x6969 || pc===0x6995) && trace.at(-1)?.pc!==pc){
      const slot=r[0xcf15], base=0xd000+256*slot;
      trace.push({pc,id:r[0xcf13],slot,index:r[0xcf16],damage:word(0xcf74),
        hp:word(base+0x41),dead:r[base+0x40]&128,count:r[base+1],flag:r[0xcf76]});
    }
    if(pc===0x289f){
      const regs=call.save().registers;
      checks.push([...position(),r[0xc0a9],regs[7],regs[1]]);
      assert.equal(bank,7);
    }
    if(pc===0x2b14) groups.push(call.save().registers[1]);
    if(pc===0x2b85){
      events.push(pc);
      const second=groups.length===2;
      assert.deepEqual([r[0xcfe0],r[0xcfe2],r[0xcfe4]],second?[1,0,3]:[1,1,1]);
      if(second) assert.equal(consumed,afterGrowth);
    }
    if(bank===13&&groups.length===2){
      const draws=consumed-afterGrowth;
      if(pc===0x4120) nextTurns.push([r[0xd800],draws]);
      if(pc===0x412a) nextMenu=draws;
      // Keep the reservations from 4579 and return a non-escape selection.
      if(pc===0x1da){ r[0xff8c]=0; return 0xc9; }
      if(pc===0x417b){
        if(!orders.length) hp=allyHP();
        else assert.deepEqual(allyHP(),hp);
        assert.equal(r[0xd815],255);
        const slots=Array.from({length:9},(_,i)=>r[0xd804+2*i]);
        orders.push({draws,slots,offsets:slots.map((_,i)=>64+8*r[0xd803+2*i]),
          eligible:[],actions:[],skipped:[]});
      }
      if(pc===0x419c){
        trace=[];
        assert.deepEqual(allyHP(),hp);
        const order=orders.at(-1), i=r[0xd802], slot=order.slots[i];
        const offset=order.offsets[i], base=0xd000+256*slot;
        if(r[base+1] && !(r[base+offset]&0x90)) order.eligible.push([i,slot,offset]);
        else {
          assert.deepEqual([r[base+1],r[base+offset]&0x80,word(base+offset+1)],[0,128,0]);
          assert.equal(offset,64);
          assert.ok(zeroAt[slot]);
          const {action,id,path}=zeroAt[slot];
          const direct=id===0x4a;
          assert.deepEqual(path.map(t=>t.pc),[direct?0x5744:0x694e,0x6969,0x6995]);
          for(const t of path) assert.deepEqual([t.id,t.slot,t.index],[id,slot,0]);
          const [start,,finish]=path;
          assert.deepEqual([start.hp,start.dead,start.count],[action.at(-1),0,1]);
          assert.deepEqual([finish.hp,finish.dead,finish.count,finish.flag],[0,128,0,1]);
          if(!direct) assert.ok(start.damage>=start.hp);
          skipHistory.push([seed,...action,orders.length,i+1,slot,id,direct?null:start.damage]);
          order.skipped.push(slot);
        }
      }
      // Script 05 has returned and DE points to this actor's record.
      if(pc===0x41bd){
        const [,,d,e]=call.save().registers;
        const i=r[0xd802], after=allyHP();
        if(comparison){
          const {slot,left,right,branch}=comparison;
          assert.equal(r[256*d+e+3],0x4a);
          assert.ok(branch && hp[slot]>0);
          const success=branch===0x5727;
          assert.deepEqual(trace.map(t=>t.pc),success?[0x5744,0x6969,0x6995]:[]);
          assert.deepEqual(after,hp.map((v,j)=>success && j===slot?0:v));
          comparison=null;
          if(override!==undefined){
            boundaries.push([right,after[slot]]);
            throw end;
          }
          const key=[left,right,after[slot]===0?hp[slot]:'unchanged'].join('/');
          chainsaws[key]=(chainsaws[key]??0)+1;
        }
        orders.at(-1).actions.push([i,d-0xd0,e]);
        for(let slot=0;slot<after.length;slot++){
          if(after[slot]) zeroAt[slot]=null;
          else if(hp[slot]) zeroAt[slot]={
            action:[orders.length,i+1,d-0xd0,e,hp[slot]],id:r[256*d+e+3],path:trace
          };
        }
        trace=null;
        hp=after;
      }
      if(pc===0x4217){
        const order=orders.at(-1);
        assert.equal(order.actions.length+order.skipped.length,9);
        assert.deepEqual(order.actions,order.eligible);
        if(nextMenu!==null) throw end;
      }
    }
    if(bank===13&&(pc===0x1d4||pc===0x1d7||pc===0x550)) return 0xc9;
    if(bank===13&&groups.length===1){
      // Branch only at the first available menu, preserving any enemy turn.
      if(pc===0x412a){
        firstMenu??=r.slice();
        menu=consumed;
        for(const a of [0xd501,0xd601,0xd701]) r[a]=0;
      }
      if(pc>=0x412a&&pc<0x412d) return [0xc3,0x17,0x42][pc-0x412a];
      if(pc===0x1dd){
        assert.equal(r[0xd845],1);
        events.push(pc);
        meat=r[0xcf10];
        input=accept?[0,0]:[255];
      }
      if(pc===0x4292){
        events.push(pc);
        assert.deepEqual(form(),original);
        before=consumed;
        assert.equal(before,menu);
        assert.equal(money(),0);
      }
      if(pc===0x4349){
        events.push(pc);
        reward=consumed-before;
        assert.equal(money(),264*reward);
        assert.equal(meat,[undefined,0x92,0x25,null][reward]);
        assert.equal(r[0xd845],Number(meat!==null));
        expected=accept&&meat!==null?transformed[meat]:original;
        assert.deepEqual(form(),expected);
      }
      if(pc===0x434e){
        events.push(pc);
        assert.deepEqual(form(),expected);
        afterGrowth=consumed;
        party=r.slice(0xc200,0xc2a0);
      }
      if(pc===0x4361 && call.save().registers[7]===9) events.push(pc);
      if(pc===0x4274||pc===0x4000||pc===0x437e) events.push(pc);
      if(pc===0x4120){
        if(!turns.length) assert.deepEqual([consumed,r[0xc0a7],r[0xc0a8]],[2,3,3]);
        turns.push(r[0xd800]);
      }
      if(pc===0x4157) r[0xff89]=2;
      if(pc===0x4160) r[0xff89]=0;
    }
    if(bank===1){
      if([0x6f6f,0x01ef,0xac,0x174,8].includes(pc)) return 0xc9;
      if(pc===0x01b9){
        assert.ok(input.length);
        r[0xff8c]=input.shift();
        return 0xc9;
      }
    }
    if((bank===12||bank===13)&&(pc===0x1e0||pc===0x1e3)) return 0xc9;
    if(bank===12&&pc===0x20) return 0xc9;
    if(pc===0xf10){
      events.push(pc);
      assert.deepEqual(r.slice(0xc200,0xc2a0),party);
      assert.deepEqual([r[0xc0a7],r[0xc0a8]],[3,3]);
      assert.deepEqual([r[0xff8b],r[0xc763],r[0xc0a9],r[0xc0aa],r[0xc0ab]],[0,0,195,3,3]);
    }
    if(pc>=0x8000) return r[pc];
    return rom[pc<0x4000?pc:(bank-1)*0x4000+pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100 || (a>=0x9800 && a<0xa000),a.toString(16));
    if(a>=0xc0a9&&a<=0xc0ab) fieldWrites.push([a,v]);
    if(a===0xc0a6){
      consumed++;
      assert.equal(v,(seed+consumed)&255);
    }
    r[a]=v;
  },bootSP,0,0);
  r.set(rom.subarray(0xe6,0xef),0xc0e0);
  for(let i=0;i<4;i++) r.set([100,0,100,0,90,90,90,90],0xc207+32*i);
  r[0xc204]=111;
  r[0xc205]=2;
  r[0xc207]=r[0xc209]=188;
  r.fill(255,0xc20f,0xc21f);
  r.set([140,4,181,2,228,254,230,254],0xc20f);
  r[0xff88]=r[0x2100]=7;
  seedDialogueStack(r);
  r.set([0xcb,0,0xc9],0xc0e9);
  r[0xc2a0]=0xe4;
  r[0xc2f6]=0xb0;
  r[0xc2fc]=0x34;
  r[0xc2fd]=0xd3;
  r[0xc2d9]=67;
  call(0xf48);
  r[0xc294]=0;
  r.set([0xe8,0x5f],0xc2a5);
  r.set([27,59,80,64],0xc42c);
  r.set([0x8c,6],0xc442);
  call(0x391d);
  assert.deepEqual(position(),[57,8]);
  function step(key){
    r[0xff89]=key;
    call(0x1a43);
    r[0xff89]=0;
    for(let j=0;j<16 && r[0xc43d];j++) call(0x1a43);
    assert.equal(r[0xc43d],0);
    call(0x1a43);
  }
  const state=call.save(),arrival=r.slice();
  function run(){
    trace=comparison=null;
    zeroAt.length=0;
    nextMenu=null;
    nextTurns.length=orders.length=0;
    meat=null; input=[];
    call.restore(state);
    r.set(arrival);
    checks.length=turns.length=events.length=fieldWrites.length=groups.length=consumed=0;
    r.set([seed,0,0,194,2,0],0xc0a6);
    try{
      step(16);
      step(128);
      step(128);
      assert.fail('次戦の行動列に未到達');
    }catch(e){if(e!==end) throw e;}
  }
  for(seed=0;seed<256;seed++) for(accept of [false,true]){
    run();
    assert.deepEqual(events,[0x2b85,0x4000,0x4274,0x437e,0x4292,
      ...(meat===null?[]:accept?[0x1dd,0x4361]:[0x1dd]),0x4349,0x434e,0xf10,0x2b85]);
    const outcome=[meat,before,reward,afterGrowth,party.slice(32)];
    if(accept){
      assert.deepEqual(outcome,control);
      counts[reward]++;
    }else control=outcome;
    assert.equal(input.length,0);
    const mode=nextTurns[0][0], first=orders[0], last=orders.at(-1);
    if(first.skipped.length){
      assert.ok(accept && meat===0x25 && mode===0);
      firstSkips.push(first.skipped);
    }
    if(mode===2) secondSkips[reward].push(last.skipped.join(','));
    assert.deepEqual(nextTurns,mode===2?[[2,2],[0,nextMenu]]:[[mode,2]]);
    assert.equal(orders.length,mode===2?2:1);
    if(mode===2) assert.ok(first.draws<=nextMenu&&nextMenu<last.draws);
    else assert.equal(nextMenu,2);
    if(!accept){
      assert.equal(mode,0);
      assert.ok(first.draws>=10&&first.draws<=17);
      if(meat!==null) assert.deepEqual(first.slots,[0,1,3,2,4,6,5,6,6]);
      reference=first;
    }else{
      modes[reward][mode]++;
      if(meat===null) assert.deepEqual(first,reference);
      else assert.deepEqual(first.slots,meat===0x92?[1,3,2,4,6,0,5,6,6]:[1,3,2,4,6,5,0,6,6]);
      assert.equal(first.draws,mode===1?2:reference.draws);
      if(mode===2) assert.ok(last.draws>reference.draws);
    }
    assert.deepEqual(turns,menu===2?[0]:[2,0]);
    assert.deepEqual(checks,[[57,8,195,8,11],[57,9,196,161,11],[57,10,197,3,11]]);
    assert.deepEqual(groups,[0x61,0xe1]);
    assert.deepEqual(fieldWrites,[
      [0xc0a9,195],[0xc0aa,3],[0xc0ab,1],[0xc0ab,2],[0xc0ab,3],
      [0xc0a9,196],[0xc0a9,197],[0xc0aa,4],[0xc0ab,4],[0xc0ab,5],[0xc0ab,6]
    ]);
  }
  assert.deepEqual(chainsaws,{'61/90/unchanged':367,'30/42/unchanged':35,'61/36/324':8,'61/36/51':4});
  // Repeat the same hit, varying only CFA5 at the comparison.
  seed=13;
  accept=true;
  for(override of [60,61,62]) run();
  assert.deepEqual(boundaries,[[60,0],[61,324],[62,324]]);
  // Keep the roll at 47 and lower CF24 to 1 to expose the hit boundary.
  for(probe of [{power:45,mask:0},{power:46,mask:0},{power:47,mask:1},{power:47,mask:2}]) run();
  assert.deepEqual(probeResults,[null,[56,37],[57,37],[28,37]]);
  // Seed, turn/position/slot/offset at HP loss, prior HP, skipped turn/position/slot, ID, damage (null for direct KO).
  assert.deepEqual(skipHistory,[
    [13,1,5,6,0x50,324,1,7,0,0x4a,null],
    [40,1,5,6,0x50,324,1,7,0,0x4a,null],
    [57,1,6,5,0x40,100,2,1,2,0xb6,238],
    [57,1,9,6,0x40,73,2,7,0,0x02,229],
    [58,1,7,5,0x40,100,2,1,2,0xb6,238],
    [60,1,5,6,0x50,324,1,7,0,0x49,375],
    [102,1,6,5,0x40,51,1,7,0,0x8d,251],
    [109,1,6,5,0x40,51,1,7,0,0x8d,251],
    ...[110,111,112].map(n=>[n,2,5,6,0x50,94,2,8,0,0x02,109]),
    [134,1,5,6,0x50,324,1,7,0,0x4a,null],
    [152,2,5,5,0x40,51,2,9,0,0x8d,250],
    [157,1,6,5,0x40,324,1,7,0,0xb6,457],
    [159,1,7,5,0x40,100,2,5,1,0xb6,238],
    [212,1,8,6,0x48,324,2,9,0,0x4a,null],
    [251,2,6,6,0x50,51,2,9,0,0x02,250]
  ]);
  assert.deepEqual(firstSkips,Array(7).fill([0]));
  assert.deepEqual(secondSkips[1].sort(),[...Array(11).fill(''),'0','0','0','1','2']);
  assert.deepEqual(secondSkips[2].sort(),['0','0','0','2,0']);
  assert.deepEqual(modes,[[],[50,0,16],[25,19,4],[142,0,0]]);
  assert.deepEqual(counts,[0,66,48,142]);
  checkShields(createCpu,rom,firstMenu);
});

// 編成61のメニュー直前を毎回復元。操作の代わりに味方枠1と対象の予約を指定する。
function checkShields(createCpu,rom,frame){
  const r=frame.slice();
  const word=a=>r[a]+256*r[a+1];
  const path=new Set();
  let compared;
  const call=createCpu(pc=>{
    if(pc===0x1e0 || pc===0x1e3 || pc===0x20) return 0xc9;
    if(pc<0x4000) return rom[pc];
    if(pc>=0x8000) return r[pc];
    if(r[0x2100]===12 && pc>=0x56b7 && pc<=0x5727){
      path.add(pc);
      if(pc===0x5710) compared=word(0xcf74);
    }
    return rom[(r[0x2100]-1)*0x4000+pc];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    r[a]=v;
  },bootSP,0,0);
  const state=call.save();
  state.registers.set([0x52,0x32],2);
  function run(slot,action,seed,extra=0){
    call.restore(state);
    r.set(frame);
    path.clear();
    compared=null;
    const base=0xd000+slot*256;
    const hp=word(base+0x41);
    assert.ok(hp>0);
    r[0x2100]=r[0xff88]=12;
    r.set([0x4a,0,20],0xd112);
    r.set([0x4a,0,slot,0],0xd143);
    r.set([0,0,1,255],0xd802);
    r[0xc0a6]=seed;
    r.set([action,0],base+0x43);
    r[base+0x2d]|=extra;
    call(0x4000);
    const bits=rom[0x32f81+8*action], shield=!!(bits&8);
    assert.deepEqual([r[0xcf15],r[0xcfaa],r[0xcfa5],r[0xcfb0]],[slot,90,slot===5?47:49,bits]);
    assert.equal(path.has(0x56cf),shield);
    const roll=rom[0x3c000+((seed+1)&255)]%101;
    const blocked=shield && roll<=rom[0x32f85+8*action];
    if(shield) assert.equal(r[0xcfb2],rom[0x32f85+8*action]);
    assert.equal(path.has(0x56d8),blocked);
    assert.equal(path.has(0x56e7),!blocked);
    assert.equal((r[0xc0a6]-seed)&255,shield&&!blocked?2:1);
    const left=100>>Number(shield)>>((r[base+0x2d]>>1)&1);
    assert.equal(compared,blocked?null:left);
    const kill=!blocked && left>r[0xcfa5];
    assert.equal(path.has(0x5727),kill);
    assert.equal(word(base+0x41),kill?0:hp);
    return Number(blocked);
  }
  for(const slot of [5,6,7]){
    for(const [action,count] of [[0,0],[14,0],[0x17,153],[0x18,176],[0x19,196],[0x1a,216],[0x1c,236],[0x7b,256],[0x9a,153]]){
      let blocks=0;
      for(let seed=0;seed<256;seed++) blocks+=run(slot,action,seed);
      assert.equal(blocks,count);
    }
    // With the first roll at 79, bronze does not block. Test both independent reductions.
    run(slot,0,0,2);
    run(slot,0x17,0,2);
  }
}
