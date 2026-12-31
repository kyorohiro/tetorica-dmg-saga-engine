import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {baseline,inventory,evaluate} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

test('SM83 消去前の 06:BF から 00:04 を越えて 00:8E へ',local,async()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=500000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  const position=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const events=[],moves=[],stop=Error();
  let exploring=false,probe=false,slot;
  const display=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  const call=createCpu(a=>{
    const pc=a,r=ram;
    if(probe && pc===0x3077){
      const regs=call.save().registers;
      assert.equal(regs[4],0xc6);
      slot=1+(regs[5]>>4);
    }
    if(probe && pc===0x391d && r[0xc443]===1) throw stop;
    if(exploring && pc===0x391d && !r[0xc443]){
      events.push([...position(),r[0xc442],r[0xc2fd]]);
      if(r[0xc442]!==4) throw stop;
    }
    if(exploring && pc===0x1ad9){
      moves.push([r[0xc443],r[0xc442]]);
      if(r[0xc443]!==6 || r[0xc442]!==0xbf) throw stop;
    }
    if(pc===0x3844 || pc===0x3887) return 0;
    if(pc===0x2cbe || display.has(a)) return 0xc9;
    if(a===0x28a1 || skip.has(a)) return 0xc9;

    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    assert.ok(a>=0xc000 || a===0x2100);
    ram[a]=v;
  },bootSP,0,0);
  ram[0xff88]=ram[0x2100]=7;
  ram.set([0xcb,0,0xc9],0xc0e9);
  seedDialogueStack(ram);
  ram[0xc2a0]=0xe4;

  ram[0xff44]=0x90;
  ram.set(rom.subarray(0xe6,0xef),0xc0e0);
  ram[0xc302]=0xd0;
  ram[0xc2fb]=1;
  ram[0xc2d9]=67;
  const initial=ram.slice(),base=call.save();
  function enter(id,n,d=0,f=0){
    exploring=false;
    ram.set(initial);call.restore(base);
    events.length=moves.length=0;
    ram[0xc2fd]=0xe0+n;
    ram[0xc2fc]=d;
    ram[0xc2fe]=f;
    ram.set([id,id===0x90?0:6],0xc442);
    call(0x391d);
    exploring=true;
    call(0x1a43);
  }
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<16 && ram[0xc43d];i++) call(0x1a43);
      assert.equal(ram[0xc43d],0);
      call(0x1a43);
    }
  }



  for(const id of [0xbf,0x4d]) for(let n=0;n<=4;n++){
    enter(id,n);
    if(id===0x4d){
      assert.deepEqual([map(),...position()],[0x634c,5,0]);
      walk('U');
    }
    assert.deepEqual(moves,id===0x4d?[[6,0xbf]]:[]);
    assert.deepEqual([map(),...position()],[0x6233,32,40]);
    for(let y=39;y>=13;y--){
      walk('U');
      assert.deepEqual([map(),...position()],[0x6233,32,y]);
    }
    walk('U');
    ram[0xff89]=1;
    assert.throws(()=>call(0x1a43),e=>e===stop);
    assert.deepEqual(events,[[32,34,4,0xe0+n],[32,13,0x8e,n===4?0xef:0xe4]]);
    assert.deepEqual([ram[0xc2fb],ram[0xc2fc],ram[0xc302],ram[0xc2d9]],[1,0,0xd0,67]);
  }
  for(let n=5;n<16;n++){
    enter(0xbf,n);
    assert.throws(()=>walk('U'.repeat(120)),e=>e===stop);
    assert.deepEqual(moves,[[6,0x4d]]);
    assert.deepEqual([map(),...position(),events.length],[0x6233,32,42,0]);
  }

  // Probe each entrance from its own arrival point. No coordinate writes.
  // 3183 returns the slot in HL. NPC 7 and 9 both send 01:E6.
  const {rows}=inventory(rom.subarray(0x1c000,0x20000)).find(m=>m.address===0x6233);
  const detour='UUUUUULUULUUUUULUULLUUUUUUUUUULUUUUUUURRUUURRUUURR';
  probe=true;
  for(const id of [0x4e,0xbf,0xca]) for(let d=0;d<16;d++) for(const f of [0,1]){
    enter(id,3,d,f);
    assert.equal(map(),0x6233);
    const fromNorth=id===0x4e;
    if(id===0xca) walk(detour);
    if(id===0xbf) walk('U'.repeat(d>=10?14:27));
    const blocked=id===0xbf && d>=10;
    const y=blocked?26:fromNorth?11:13;
    assert.deepEqual(position(),[32,y]);
    const npc=blocked?6:d===0?3:f?7:d===3?9:null;
    const direction=fromNorth?'D':'U';
    if(!npc){
      walk(direction);
      assert.deepEqual(position(),[32,12]);
      continue;
    }
    function talk(key,target){
      slot=null;
      walk(key);
      assert.deepEqual(position(),[32,y]);
      ram[0xff89]=1;
      assert.throws(()=>call(0x1a43),e=>e===stop);
      const values=new Uint8Array(32);
      values[13]=d;
      values[17]=f;
      const row=evaluate(rows,values,[]).find(r=>r.slot===slot);
      assert.equal(row.number,target);
      assert.deepEqual([ram[0xc443],ram[0xc442]],[row.type,row.event]);
    }
    talk(direction,npc);
    if(fromNorth && d===0){
      enter(id,3,d,f);
      talk('U',1);
    }
  }
  function explore(origin){
    const seen=new Map(),ends=new Map();
    function add(){
      assert.equal(map(),origin);
      const key=position().join(',');
      if(!seen.has(key)) seen.set(key,{cpu:call.save(),memory:ram.slice()});
    }
    add();
    for(const item of seen.values()) for(const k of 'UDLR'){
      ram.set(item.memory);
      call.restore(item.cpu);
      try { walk(k);add(); }
      catch(e){
        if(e!==stop) throw e;
        ends.set(ram[0xc443]*256+ram[0xc442],position());
      }
    }
    return {seen,ends};
  }

  // Check every reachable neighbor of NPC 2, stopping before a transfer
  // or another event. BF resumes after the forced corridor and event 04.
  for(const id of [0x4e,0xbf,0xca]){
    enter(id,3);
    if(id===0xbf) walk('U'.repeat(27));
    const {seen}=explore(0x6233);
    assert.equal(seen.size,id===0x4e?1:312);
    assert.equal(seen.has('32,11'),id===0x4e);
    for(const neighbor of ['32,10','32,12','31,11','33,11']) assert.ok(!seen.has(neighbor));
  }
  probe=false;

  for(const id of [0x90,0x75]){
    enter(id,3);
    const origin=map();
    assert.deepEqual([origin,...position()],id===0x90?[0x634c,54,57]:[0x628c,0,0]);
    assert.equal(ram[0xc2fd],0xe3);
    const {seen,ends}=explore(origin);
    assert.equal(seen.size,id===0x90?438:1);
    assert.deepEqual([...ends],id===0x90?[[0x91,[54,56]],[0x42,[32,11]]]:[]);
  }
});

test('07:634C と 06:75 の参照元',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  assert.deepEqual(maps.find(m=>m.address===0x634c).refs,['05:B2','05:B7','06:4D','06:BE']);
  const ids=new Set([0x5b2,0x5b7,0x64d,0x6be,0x6bf,0x675]);
  const direct=maps.flatMap(m=>[...m.entries,...m.rows]
    .map(e=>[m.address,e.type*256+(e.arg??e.event)]).filter(([,id])=>ids.has(id)));
  assert.deepEqual(direct,[[0x6233,0x64d],[0x634c,0x6bf],[0x634c,0x5b2],[0x634c,0x6be]]);
  const hits=[];
  for(const bank of [10,11,15]) for(let pc=0x4001;pc<0x7fff;pc++){
    const p=(bank-1)*0x4000+pc,id=rom.readUInt16BE(p);
    if(ids.has(id)) hits.push([bank,pc,rom[p-1],id]);
  }
  assert.deepEqual(hits,[[10,0x5c78,0xd8,0x675],[11,0x66d0,0x19,0x5b7]]);
});

test('状態11を変更する会話の終了値と途中停止を区別する',local,async()=>{
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  const writers=new Set(), outcomes={};
  for(let id=0;id<1024;id++){
    const entry=scriptEntry(rom,id>>8,id&255);
    if(entry.kind!=='script') continue;
    for(let n=0;n<16;n++) for(const answer of [0,1,67]){
      const values=new Uint8Array(32).fill(n);
      values[0x11]=0;
      const {steps,end}=dialogue(rom,entry,values,Array(40).fill(answer));
      const last=steps.findLast(s=>s.id===0x11 && s.after!=null);
      if(!last) continue;
      writers.add(id);
      if(end==='finished') assert.equal(last.after,0,id.toString(16));
      else assert.deepEqual([id,last.after],end==='battle'?[0x85,1]:[0x1e8,3]);
      outcomes[end]=(outcomes[end]??0)+1;
    }
  }
  assert.equal(writers.size,21);
  assert.deepEqual(outcomes,{finished:619,battle:6,restart:48});
});

test('状態書込の直接参照候補と 08:435D の地形データを区別する',{skip:!existsSync(file)},async()=>{
  const {commands}=await import('../docs/viewer/terrain.mjs');
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  // Raw matches only. Indirect addressing and bulk copies are outside this scan.
  const hits=hex=>{
    const bytes=Buffer.from(hex,'hex'),offsets=[];
    for(let p=rom.indexOf(bytes);p>=0;p=rom.indexOf(bytes,p+1)) offsets.push(p);
    return offsets;
  };
  assert.deepEqual(hits('cd9501'),[0x3c1c,0x3c5a,0x5cb5,0x5cba]);
  assert.deepEqual(hits('c39501'),[]);
  assert.deepEqual(hits('c34a06'),[0x195,0xb5c]);
  assert.deepEqual(hits('cd4a06'),[0x2035d]);
  const terrain=commands(rom,0x486b).ops.find(op=>op.pc===0x2035c);
  assert.deepEqual([terrain.op,terrain.size],[6,4]);
  assert.deepEqual(hits('eafec2'),[]);
});

test('状態11の変更経路を独立した進行値と選択肢で再検査する',{skip:!existsSync(file)},async()=>{
  const {dialogue}=await import('../docs/viewer/dialogue.mjs');
  const {scriptEntry}=await import('../docs/viewer/movement.mjs');
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  // Replay from entry when a new state predicate or unanswered prompt appears.
  // Selection does not branch in dialogue(). Assume completed creation and battle.
  const inputs={battle:[0],choice:[0,1],search:[0,1],creation:[0],selection:[255],
    counter:Array.from({length:256},(_,i)=>i)};
  let count=0;
  const writers=new Set(),ends={};
  for(let id=0;id<1024;id++){
    const entry=scriptEntry(rom,id>>8,id&255);
    if(entry.kind!=='script')continue;
    const pending=[{values:new Map([[0x11,0]]),answers:[]}];
    while(pending.length){
      if(++count>100000)throw Error(id.toString(16));
      const {values,answers}=pending.pop();
      const state=new Uint8Array(32);
      for(const [k,v] of values)state[k]=v;
      const {steps,end}=dialogue(rom,entry,state,answers);
      const check=steps.find(s=>s.op===0x15 && s.min!=null && !values.has(s.id));
      if(check){
        for(let v=0;v<16;v++)pending.push({values:new Map(values).set(check.id,v),answers});
        continue;
      }
      const last=steps.at(-1);
      const opts=inputs[end];
      if(opts){
        for(const v of opts)pending.push({values,answers:[...answers,v]});
        continue;
      }
      if(end==='unsupported')assert.deepEqual([id,last.bank,last.pc,last.op],[0xc4,11,0x7b01,0x2e]);
      ends[end]=(ends[end]??0)+1;
      const writes=steps.filter(s=>s.id===0x11 && s.after!=null);
      if(!writes.length)continue;
      writers.add(id);
      if(id===0x1e8){
        assert.equal(end,'restart');
        assert.equal(writes.at(-1).after,3);
      }else{
        assert.equal(end,'finished');
        assert.deepEqual(writes.map(s=>s.after),id===0x77?[1,2,0]:[1,0]);
      }
    }
  }
  assert.deepEqual([...writers],[0x14,0x1d,0x30,0x36,0x37,0x38,0x39,0x3a,0x4e,0x5e,0x77,0x85,0xa7,0xa8,
    0x1b6,0x1c2,0x1c3,0x1c4,0x1c5,0x1e6,0x1e8]);
  assert.deepEqual(ends,{finished:33610,unsupported:1,restart:1});
});
