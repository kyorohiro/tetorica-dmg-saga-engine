import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {inventory,evaluate} from '../docs/viewer/maps.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {dismountOptions, movementOptions, occupancy, interaction} from '../docs/viewer/movement.mjs';

test('Initial terrain mask, layer bit, occupancy and omitted candidates',()=>{
  const rom=new Uint8Array(262144), cells=new Uint8Array(4096);
  const row={x:1,y:1,slot:1};
  const neighbor={x:1,y:2,number:5};
  const attrs=rom.subarray(0x1f020,0x1f040);
  attrs.set([1,2,128,3,7]);
  cells[1]=33;
  cells[64]=2;
  cells[66]=3;
  cells[129]=4;
  const inspect=()=>movementOptions(rom,1,cells,[row,neighbor],row);
  const statuses=()=>inspect().map(m=>m.status);
  assert.deepEqual(statuses(),['mask','mask','wall','mask']);
  attrs[0]=0;
  assert.deepEqual(statuses(),['open','open','wall','both']);
  neighbor.slot=2;
  assert.equal(inspect()[0].occupant,5);
  attrs[0]=4;
  assert.deepEqual(statuses(),['occupied','unknown','wall','both']);
  row.x=0;
  row.y=63;
  assert.equal(inspect()[0].status,'outside');
  assert.equal(inspect()[2].status,'outside');
});

const path='w/roms/SaGa2.gb';
test('Local stationary NPC directions at two synthetic progress states',{skip:!existsSync(path)},()=>{
  const rom=readFileSync(path);
  const maps=inventory(rom.subarray(7*16384,8*16384));
  for(const [value,expected] of [[0,{open:339,mask:66,occupied:7}],[15,{open:269,mask:49,occupied:2}]]) {
    const values=new Uint8Array(32).fill(value), totals={};
    for(const map of maps) {
      const terrain=commands(rom,map.address);
      const cells=drawTiles(terrain,values,rom);
      const rows=evaluate(map.rows,values,[]);
      for(const row of rows) {
        if (!row.slot || row.fixed) continue;
        for(const {status} of movementOptions(rom,terrain.set,cells,rows,row))
          totals[status]=(totals[status]??0)+1;
      }
    }
    assert.deepEqual(totals,expected);
  }
});

test('Destination is reserved on first pixel, not when coordinates change',()=>{
  const rom=new Uint8Array(262144), cells=new Uint8Array(4096);
  const row={x:8,y:8,slot:1}, player={x:8,y:9};
  const inspect=p=>movementOptions(rom,0,cells,[row],row,p);
  const [move]=inspect();
  assert.deepEqual(occupancy(row,move,0),{source:true,destination:null});
  for (const step of [1,8,16,17]) {
    assert.deepEqual(occupancy(row,move,step),{source:false,destination:'moving'});
    assert.deepEqual(occupancy(row,inspect(player)[0],step),{source:true,destination:'player'});
    assert.deepEqual(occupancy({...row,fixed:true},move,step),{source:true,destination:null});
  }
  assert.deepEqual(inspect(player).map(m=>m.status),['player','open','open','open']);
  assert.deepEqual(occupancy(row,{status:'occupied'},1),{source:true,destination:'neighbor'});
  assert.deepEqual(occupancy({...row,slot:undefined},move,1),{source:false,destination:null});
});

test('A-button gate, special routes and posture are independent of walking',()=>{
  const rom=new Uint8Array(262144);
  rom.set([0x22,0x42],10*16384);
  rom.set([0x34,0x52],10*16384+2*258);
  const row={slot:1,type:2,event:2,direction:0,pose:2,fixed:true};
  const talk=(props={},target=1,mask=2,state=0)=>interaction(rom,{...row,...props},{target,mask},3,state);
  assert.deepEqual(talk(),{kind:'script',direction:3,bank:10,table:0x4204,pc:0x5234});
  assert.equal(talk({pose:3,fixed:false}).direction,0);
  assert.equal(talk({},2).kind,'blocked');
  assert.equal(talk({},4).kind,'unknown');
  assert.equal(talk({},0xc0,null).kind,'script');
  assert.equal(talk({},4,0).kind,'script');
  assert.equal(talk({},1,2,1).kind,'alternate');
  assert.equal(talk({slot:null}).kind,'unavailable');
  assert.equal(talk({type:0,event:0x70}).kind,'exception');
  assert.equal(talk({type:1}).kind,'invalid');
  assert.deepEqual(talk({type:4}),{kind:'special',direction:0});
  for (const type of [9,10]) assert.deepEqual(talk({type}),{kind:'up',direction:1});
});

test('Local candidate routes with placement and terrain gates forced open',{skip:!existsSync(path)},()=>{
  const rom=readFileSync(path);
  const counts={};
  for (const {rows} of inventory(rom.subarray(7*16384,8*16384))) {
    for (const r of rows) {
      const result=interaction(rom,{...r,slot:1},{mask:0,target:0},r.direction^1);
      const key=result.kind==='script' ? result.bank+'-'+(result.direction===r.direction?'keep':'turn') : result.kind;
      counts[key]=(counts[key]??0)+1;
    }
  }
  assert.deepEqual(counts,{'11-keep':68,'11-turn':115,'10-keep':64,'10-turn':183,special:85,up:127});
});

test('F0:05 checks bounds and occupancy before terrain, with separate high-bit rules',()=>{
  const rom=new Uint8Array(262144), cells=new Uint8Array(4096);
  const attrs=rom.subarray(0x1f000,0x1f020);
  cells[129]=1; cells[1]=2; cells[64]=3; cells[66]=4;
  const check=()=>dismountOptions(rom,0,cells,[],1,1).map(m=>m.status);
  attrs.set([1,2,1,3,0x80]);
  assert.deepEqual(check(),['mask','allowed','both','allowed']);
  attrs.set([1,0xbf,0xc0,0xdf,0xe0]);
  assert.deepEqual(check(),['allowed','allowed','allowed','event']);
  attrs.set([4,0,1,3,0xff]);
  assert.deepEqual(check(),['allowed','unknown','both','event']);
  assert.deepEqual(dismountOptions(rom,0,cells,[{slot:1,x:1,y:0}],0,0).map(m=>m.status),
    ['both','outside','outside','occupied']);
});

test('Local 05:73 arrival has three candidate dismount directions at initial placement',
  {skip:!existsSync('w/roms/SaGa2.gb')},()=>{
  const rom=readFileSync('w/roms/SaGa2.gb');
  const t=commands(rom,0x54f7), state=new Uint8Array(32);
  state[6]=3;
  const options=dismountOptions(rom,t.set,drawTiles(t,state,rom),[],44,3);
  assert.deepEqual(options.map(m=>[m.attribute,m.status]),
    [[0x31,'allowed'],[3,'both'],[1,'allowed'],[1,'allowed']]);
});
