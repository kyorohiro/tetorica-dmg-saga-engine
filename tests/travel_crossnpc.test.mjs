import {seedDialogueStack,bootSP} from './sm83_stack.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {baseline,inventory} from '../docs/viewer/maps.mjs';

const file='w/roms/SaGa2.gb';
const cpu=process.env.TETORICA_SM83 ? pathToFileURL(process.env.TETORICA_SM83)
  : new URL('../../../docs/vgm_analyzer/gbs/cpu.js',import.meta.url);
const local={skip:!existsSync(file)?'手元の SaGa2.gb が必要':!existsSync(cpu)?'TETORICA_SM83 に cpu.js を指定':false};

function fixture(){
  const rom=readFileSync(file);
  assert.equal(createHash('sha256').update(rom).digest('hex'),baseline);
  return rom;
}

test('属性04の通常マスと初期配置候補の隣接を調べる',{skip:!existsSync(file)},()=>{
  const rom=fixture(),hits=[];
  const maps=inventory(rom.subarray(0x1c000,0x20000),{include0E:true});
  assert.equal(maps.length,219);
  for(const map of maps){
    const t=commands(rom,map.address);
    const ids=new Set(t.ops.filter(o=>o.op===10).map(o=>o.id));
    assert.ok(ids.size<=1);
    for(let v=0;v<(ids.size?16:1);v++){
      const cells=drawTiles(t,new Uint8Array(32).fill(v),rom);
      for(const row of map.rows){
        for(const [x,y] of [[row.x+1,row.y],[row.x-1,row.y],[row.x,row.y+1],[row.x,row.y-1]]){
          if(x<0||y<0||x>=64||y>=64)continue;
          const tile=cells[64*y+x]&31;
          if(tile>=3 && tile<3+map.tileCount)continue;
          if(rom[0x1f000+32*t.set+tile]===4){
            assert.ok(row.fixed);
            assert.equal(ids.size,0);
            hits.push([map.address,x,y,row.number]);
          }
        }
      }
    }
  }
  assert.deepEqual(hits,[[0x4f1d,41,41,3],[0x4f1d,40,40,3],[0x58cc,22,15,1]]);
});

async function runtime(){
  const rom=fixture();
  const source=readFileSync(cpu,'utf8');
  const extended=source.replace('budget=100000;', 'budget=3000000;');
  assert.notEqual(extended,source);
  const {createCpu}=await import('data:text/javascript;base64,'+Buffer.from(extended).toString('base64'));
  const ram=new Uint8Array(65536);
  const events=[], transfers=[];
  const skip=new Set([0xac,0x2f7f,0x1a97,0x10,0x3e5b,0x2ece,0x1f55,0x1f23,0x20c8,0x3e4c,0x21ea,0x20db,0x1ec2,
    0x2104,0x2155,0x29e2,0x1a6f,0x3249,0x212c,0x2178]);
  const dialogue=new Set([0x68f,0x728,0x731,0x754,0xe06,0x1045,0xcc2,0x1570]);
  let menu=null;
  const call=createCpu(a=>{
    if(menu){
      if(a>=0xe000 && a<0xfe00) a-=0x2000;
      if([0x18,0xa4,0x1ad].includes(a)) return 0xc9;
      if(ram[0x2100]===1 && [0x5e77,0x5eb1,0x5f2b].includes(a)) return 0xc9;
      if([0x31c5,0x1ec2,0x31d9,0x31e1,0x31f2,0x363f,0x1a60,0x1a7].includes(a) ||
         (ram[0x2100]===1 && [0x5471,0x5f51,0x6007,0x6053].includes(a))){
        if(call.save().pc===a) menu.trace.push(a);
        if(a===0x31f2 || a===0x31d9) assert.equal(ram[0xc452],0x80);
      }
      if(a===0x1ec2) return rom[a];
      if(a===0x1a7) return 0x3e;
      if(a===0x1a8){
        assert.ok(menu.keys.length);
        return menu.keys.shift();
      }
      if(a===0x1a9) return 0xc9;
    }
    if(a===0x3844 || a===0x3887) return 0;
    if(a===0x2cbe) return 0xc9;
    if(a===0x1bf0) transfers.push(ram[0xc443]*256+ram[0xc442]);
    if(a===0x391d && ram[0xc443]<=1) events.push(ram[0xc443]*256+ram[0xc442]);
    if(skip.has(a) || a===0x28a1 || dialogue.has(a)) return 0xc9;
    if(a<0x4000) return rom[a];
    if(a<0x8000) return rom[(ram[0x2100]-1)*0x4000+a];
    return ram[a];
  },(a,v)=>{
    if(menu && a>=0xe000 && a<0xfe00) a-=0x2000;
    if(menu && (a===0xc434 || (a>=0xc600 && a<0xc630))){
      assert.equal(v,ram[a]);
      menu.writes.push(a);
    }
    assert.ok(a>=0xc000 || a===0x2100 || (menu && a>=0x9800 && a<0xa000));
    if(menu && a===0xc2a0) menu.orderWrites.push(v);
    ram[a]=v;
  },bootSP,0,0);
  function walk(path){
    for(const k of path){
      ram[0xff89]={U:64,D:128,L:32,R:16,A:1}[k];
      call(0x1a43);
      ram[0xff89]=0;
      for(let i=0;i<160 && ram[0xc43d];i++) call(0x1a43);
      call(0x1a43);
    }
  }
  const initial=call.save();
  const pos=()=>[(ram[0xc42c]+5)&255,(ram[0xc42d]+4)&255,ram[0xc434]];
  const map=()=>ram[0xc2a5]+256*ram[0xc2a6];
  function enter(id,type,state,order=0xe4){
    call.restore(initial);
    ram.fill(0);
    ram[0xff44]=0x90;
    ram.set(rom.subarray(0xe6,0xef),0xc0e0);
    events.length=transfers.length=0;
    ram[0xff88]=ram[0x2100]=7;
    ram.set([0xcb,0,0xc9],0xc0e9);
    seedDialogueStack(ram);
    ram[0xc2a0]=order;
    ram[0xc2fd]=0xff;
    ram.fill(255,0xc2b9,0xc2d9);

    ram[0xc2fe]=state;
    ram.set([id,type],0xc442);
    call(0x391d);

  }
  function openMenu(button,keys){
    menu={trace:[],writes:[],orderWrites:[],keys};
    ram[0xff89]=button;
    call(0x1a43);
    ram[0xff89]=0;
    call(0x1a43);
    assert.deepEqual(keys,[]);
    const result=menu;
    menu=null;
    return result;
  }
  return {openMenu,ram,call,events,transfers,walk,pos,map,enter};
}

test('転送から歩いて固定枠を正面にし、C434別に会話要求を確認する',local,async()=>{
  const {ram,call,events,transfers,walk,pos,map,enter}=await runtime();
  const short='DDDRRR',long='DRRRRRRRUULDDDD';
  for(const [path,x,y,face,mask] of [
    [short,40,40,0,1],[long+'LLL',40,40,0,2],
    [short+'RD',41,41,2,1],[long+'DLL',41,41,2,2],
    ['UURRUUUUUUUUURUUUUUUURRRRURRRRRRRRRDDDDDDDDDDDRRRDR',22,15,1,1],
    ['UUU',22,15,1,2]
  ]){
    const returning=x===22 && mask===2;
    const [id,type,state]=x===22?[returning?0xe1:0x15,6,1]:[0x6f,5,0];
    enter(id,type,state);
    if(returning){
      // 58EE から南へ出て 06:E2 で 58CC に戻り、00:30 を踏む。
      assert.equal(map(),0x58ee);
      assert.deepEqual(pos().slice(0,2),[2,5]);
      walk('D');
      assert.equal(map(),0x58cc);
      assert.deepEqual(pos(),[18,19,0]);
      walk('DRRRUUR');
      assert.deepEqual(pos(),[22,18,2]);
      assert.deepEqual(events,[0x30]);
    }
    walk(path.slice(0,-1));
    if(state) assert.deepEqual(pos(),returning?[22,16,2]:[21,15,1]);
    assert.equal(ram[0xc434],mask);
    walk(path.at(-1));
    assert.deepEqual(pos(),[x,y,mask]);
    walk('DULR'[face]);
    assert.deepEqual(pos(),[x,y,mask]);
    assert.equal(ram[0xc436],face);
    assert.equal(ram[0xc2fe]&15,state);
    assert.equal(map(),state?0x58cc:0x4f1d);
    assert.deepEqual(transfers,returning?[0x6e1,0x6e2]:[type*256+id]);
    assert.deepEqual(events,returning?[0x30]:[]);
    const p=state?0xc600:0xc620;
    assert.deepEqual([ram[p]&63,ram[p+2]&63,ram[p+9],ram[p+10],ram[p+11]],
      state?[22,14,0,0,0]:[40,41,0x1d,0,2]);
    ram[0xff89]=1;
    ram[0xc442]=ram[0xc443]=255;
    call(0x3039);
    assert.deepEqual([ram[0xc442],ram[0xc443]],state?[0,0]:mask===2?[0x1d,0]:[255,255]);
  }
});

test('06:15から58CCを歩き、途中のA入力と固定枠の有無を比較する',local,async()=>{
  const {ram,call,events,transfers,walk,pos,map,enter}=await runtime();
  const north='UURRUUUUUUUUURUUUUUUURRRRURRRRRRRRRRRRRDDDDDDDDDD';
  for(const state of [0,1]){
    enter(0x15,6,state);
    assert.deepEqual(pos(),[2,22,0]);
    walk(north);
    assert.deepEqual(pos(),[22,13,2]);
    if(state){
      walk('DA');
      assert.deepEqual(events,[0]);
      events.length=0;
    }
    walk('DD');
    assert.deepEqual(pos(),state?[22,13,2]:[22,15,2]);
    assert.deepEqual(transfers,[0x615]);
    assert.deepEqual(events,[]);
  }

  enter(0x15,6,1);
  const queue=[],seen=new Set(),target=new Set(),exits=new Set();
  const poses=process.env.TETORICA_CROSSNPC_POSES==='1';
  const talks=new Set(), unopened=new Set(), arrivals=new Set();
  let triggered=false;
  const boxes=()=>((ram[0xc30c]>>4)&1)|((ram[0xc310]&1)<<1);
  function enqueue(){
    const [x,y,mask]=pos();
    const fields=[x,y,mask,ram[0xc436],ram[0xc43d],...ram.slice(0xc2f6,0xc316)];
    if(poses) fields.push(ram[0xc605],ram[0xc615],ram[0xc625]);
    const key=fields.join(',');
    if(seen.has(key))return;
    seen.add(key);
    if(!boxes() && ram[0xc605]===2) unopened.add(key);
    if(x===22 && y===15){
      target.add(mask);
      arrivals.add(boxes());
    }
    queue.push([ram.slice(),call.save()]);
  }
  enqueue();
  while(queue.length){
    const [memory,cpuState]=queue.shift();
    for(const k of 'UDLRA'){
      ram.set(memory);
      call.restore(cpuState);
      events.length=transfers.length=0;
      const before=pos();
      walk(k);
      if(k==='A'){
        assert.deepEqual(pos(),before);
        assert.deepEqual(transfers,[]);
        // 固定枠3件の +05（向き・姿勢）だけは変わり得る。
        for(let i=0xc600;i<0xc630;i++) if((i&15)!==5)assert.equal(ram[i],memory[i]);
        if(events.length){
          assert.deepEqual(events,[0]);
          talks.add([...before,ram[0xc436],ram[0xc605]].join(','));
        }
      }
      if(transfers.length){
        transfers.forEach(id=>exits.add(id));
        continue;
      }
      assert.equal(map(),0x58cc);
      assert.equal(ram[0xc2fe]&15,1);
      if(k!=='A' && events.length){
        triggered=true;
        assert.deepEqual(events,[0x30]);
        assert.deepEqual(pos(),[22,18,1]);
      }
      enqueue();
    }
  }
  assert.ok(triggered);
  assert.equal(unopened.size,605);
  assert.equal(seen.size,poses?10869:2417);
  assert.deepEqual(arrivals,new Set([0,1,2,3]));
  assert.deepEqual(talks,new Set(['21,14,1,3,162','22,13,2,0,82','22,15,1,1,2']));
  assert.deepEqual([...exits],[0x616]);
  assert.deepEqual([...target],[1]);
});

const menuRoutes=[
  [0x15,'UURRUUUUUUUUURUUUUUUURRRRURRRRRRRRRDDDDDDDDDDDRRRDRU',15,1,1,2],
  [0x15,'UURRUUUUUUUUURUUUUUUURRRRURRRRRRRRRRRRRDDDDDDDDDDDA',13,2,0,0x52],
  [0xe1,'DDRRRUURUUUU',15,2,1,2]
];

// 初期隊列 E4 から1組だけ交換。最初のケースは Start → B の対照。
for(const [i,j,expected] of [
  [0,0,0xe4],[0,1,0xe1],[0,2,0xc6],[0,3,0x27],[1,2,0xd8],[1,3,0x6c],[2,3,0xb4]
]){
  const action=j ? `隊列変更（${i+1}番と${j+1}番）` : 'StartからBで復帰';
  test(`58CCで${action}後の固定枠の占有と会話を確かめる`,local,async()=>{
    const {ram,events,transfers,walk,pos,map,enter,openMenu}=await runtime();
    for(const [id,path,y,mask,face,pose] of menuRoutes){
      enter(id,6,1);
      walk(path);
      const before=[22,y,mask];
      assert.deepEqual(pos(),before);
      assert.equal(ram[0xc436],face);
      assert.equal(ram[0xc605],pose);
      const slots=ram.slice(0xc600,0xc630);
      events.length=transfers.length=0;
      assert.equal(ram[0xc2a0],0xe4);
      const keys=[...Array(i).fill(128),1,...Array(j-i).fill(128),1,2];
      const {trace,writes}=j ? openMenu(4,keys) : openMenu(8,[2]);
      assert.equal(ram[0xc2a0],expected);
      assert.deepEqual(trace,j
        ? [0x31c5,0x5f51,...Array(j+2).fill(0x1a7),0x6007,0x6053,0x6053,0x1a7,0x1ec2,0x31d9,0x363f,0x1a60,0x1a60]
        : [0x31e1,0x5471,0x1a7,0x31f2,0x363f,0x1a60,0x1a60]);
      const perLoop=y===13?[0xc607,0xc617,0xc627]:[0xc607,0xc627];
      assert.deepEqual(writes,[...perLoop,...perLoop]);
      assert.deepEqual(ram.slice(0xc600,0xc630),slots);
      assert.equal(ram[0xc436],face);
      assert.deepEqual(pos(),before);
      assert.deepEqual(events,[]);
      walk(y===13?'DDA':'UA');
      assert.deepEqual(pos(),before);
      assert.deepEqual(events,[0]);
      assert.deepEqual(transfers,[]);
      assert.equal(map(),0x58cc);
    }
  });
}

test('58CCで初期隊列24通りからSelectを閉じずに2回続けて交換',local,async()=>{
  const {ram,call,events,transfers,walk,pos,map,enter,openMenu}=await runtime();
  const orders=[],swaps=[];
  for(let order=0;order<256;order++){
    const members=[0,2,4,6].map(shift=>(order>>shift)&3);
    if(new Set(members).size===4) orders.push(order);
  }
  assert.equal(orders.length,24);
  for(let i=0;i<3;i++)for(let j=i+1;j<4;j++){
    const keys=[...Array(i).fill(128),1,...Array(j-i).fill(128),1];
    const swap=order=>{
      const delta=((order>>(2*i))^(order>>(2*j)))&3;
      return order^(delta<<(2*i))^(delta<<(2*j));
    };
    swaps.push({keys,swap});
  }
  const exhaustive=process.env.TETORICA_CROSSNPC_ORDERS==='1';
  for(const [id,path,y,mask,face,pose] of menuRoutes)for(const [index,order] of orders.entries()){
    enter(id,6,1,order);
    walk(path);
    const before=ram.slice(),cpuState=call.save();
    const perLoop=y===13?[0xc607,0xc617,0xc627]:[0xc607,0xc627];
    assert.deepEqual(pos(),[22,y,mask]);
    assert.equal(ram[0xc2a0],order);
    // 通常は初回の交換を隊列ごとに振り分け、経路ごとに全36組を4回ずつ通す。
    const initialSwaps=exhaustive?swaps:[swaps[index%swaps.length]];
    for(const first of initialSwaps)for(const second of swaps){
      ram.set(before);
      call.restore(cpuState);
      events.length=transfers.length=0;
      const {writes,orderWrites}=openMenu(4,[...first.keys,...second.keys,2]);
      const midway=first.swap(order),after=second.swap(midway);
      assert.equal(orderWrites.length,4);
      assert.deepEqual([orderWrites[1],orderWrites[3],ram[0xc2a0]],[midway,after,after]);
      assert.deepEqual(writes,[...perLoop,...perLoop]);
      assert.deepEqual(ram.slice(0xc600,0xc630),before.subarray(0xc600,0xc630));
      assert.equal(ram[0xc436],face);
      assert.equal(ram[0xc605],pose);
      assert.deepEqual(pos(),[22,y,mask]);
      assert.deepEqual(events,[]);
      walk(y===13?'DDA':'UA');
      assert.deepEqual(pos(),[22,y,mask]);
      assert.deepEqual(events,[0]);
      assert.deepEqual(transfers,[]);
      assert.equal(map(),0x58cc);
    }
  }
});
