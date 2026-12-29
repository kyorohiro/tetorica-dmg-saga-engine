import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {inventory,evaluate} from '../viewer/maps.mjs';
import {commands,drawTiles} from '../viewer/terrain.mjs';
import {movementOptions} from '../viewer/movement.mjs';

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
