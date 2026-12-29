import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {inventory,evaluate,inspectCell} from '../docs/viewer/maps.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {dismountOptions} from '../docs/viewer/movement.mjs';
import {raceComparison,raceMaps} from '../docs/viewer/race.mjs';

const file='w/roms/SaGa2.gb';
test('Local race gates depend on riding slot and each checkpoint counter',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), maps=inventory(rom.subarray(0x1c000,0x20000));
  const state=new Uint8Array(32);
  const rows=raceComparison(rom,maps,state);
  assert.deepEqual(rows.map(r=>[r.price,r.speed,r.updates,...r.encounters]),[
    [1000,8,2,6,134,7,135],[800,4,4,null,134,7,135],
    [600,2,8,null,null,7,135],[0,1,16,null,null,null,135]
  ]);
  assert.ok(state.every(n=>n===0));
  for(let i=0;i<4;i++){
    state[0x14+i]=1;
    assert.deepEqual(raceComparison(rom,maps,state),rows);
    state[0x14+i]=2;
    const changed=raceComparison(rom,maps,state);
    for(const [j,row] of changed.entries())
      assert.deepEqual(row.encounters,rows[j].encounters.map((id,k)=>i===k?null:id));
    state[0x14+i]=0;
  }
});

test('Local race transfer tiles allow dismount checks with initial occupancy',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file), maps=inventory(rom.subarray(0x1c000,0x20000));
  for(const [i,id] of [0x2d,0x37,0x38,0x39].entries()){
    const p=0x1c400+4*id, address=rom.readUInt16LE(p), x=rom[p+2]&63, y=rom[p+3]&63;
    assert.equal(address,raceMaps[i]);
    const map=maps.find(m=>m.address===address), t=commands(rom,address);
    for(let n=1;n<=4;n++){
      const state=new Uint8Array(32);
      state[0x13]=state[0x1f]=n;
      const cells=drawTiles(t,state,rom), rows=evaluate(map.rows,state,[]);
      const tile=inspectCell(map,cells,rom,t.set,rows,x,y);
      assert.deepEqual([tile.numbered,tile.attribute],[false,1]);
      assert.deepEqual(dismountOptions(rom,t.set,cells,rows,x,y).map(m=>m.status),
        [i?'allowed':'both','allowed','allowed','allowed']);
    }
  }
});
