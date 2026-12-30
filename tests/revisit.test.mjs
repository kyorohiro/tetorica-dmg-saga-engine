import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {inventory,evaluate,transfers} from '../docs/viewer/maps.mjs';
import {interaction,movementOptions} from '../docs/viewer/movement.mjs';
import {commands,drawTiles} from '../docs/viewer/terrain.mjs';
import {dialogue} from '../docs/viewer/dialogue.mjs';
import {revisit} from '../docs/viewer/revisit.mjs';

const file='w/roms/SaGa2.gb';
test('Local re-entry after completed conversations preserves preview inputs',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file),values=new Uint8Array(32),bits=new Uint8Array(256);
  const totals={};
  for(const map of inventory(rom.subarray(0x1c000,0x20000))){
    const rows=evaluate(map.rows,values,bits);
    if(!rows.some(r=>r.slot)) continue;
    const terrain=commands(rom,map.address),cells=drawTiles(terrain,values,rom);
    for(const actor of rows){
      if(actor!==rows.find(r=>r.slot&&r.x===actor.x&&r.y===actor.y)) continue;
      for(const [side,move] of movementOptions(rom,terrain.set,cells,rows,actor).entries()){
        const entry=interaction(rom,actor,move,side);
        if(entry.kind!=='script') continue;
        const {steps,end}=dialogue(rom,entry,values);
        if(end!=='finished'||transfers(rom,steps,values,bits).length||
          !steps.some(s=>s.after!=null||s.bit!=null)) continue;
        const result=revisit(rom,map,terrain,values,bits,actor,side,steps);
        const type=!result.next?'gone':actor.number!==result.next.number?'swap':
          result.branch?'branch':result.kind;
        totals[type]=(totals[type]??0)+1;
        if(map.address===0x4a0a && actor.number===11){
          assert.equal(result.next.number,12);
          assert.equal(result.state[1],3);
        }
        if(map.address===0x501b && actor.number===6){
          assert.deepEqual(result.branch.map(s=>[s.pc,s.value,s.pass]),[[0x4a49,0,true],[0x4a49,1,false]]);
        }
        if(map.address===0x55ba && actor.number===12) assert.equal(result.end,'counter');
      }
    }
  }
  assert.deepEqual(totals,{script:285,swap:4,gone:27,branch:20});
  assert.ok(!values.some(Boolean)&&!bits.some(Boolean));
});
