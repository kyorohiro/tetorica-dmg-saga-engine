import test from 'node:test';
import assert from 'node:assert/strict';
import {camera} from '../docs/engine/draw.mjs';
import {ferry} from '../docs/engine/ferry.mjs';

test('field camera keeps the full sprite visible and clamps at all four edges',()=>{
  for(const map of Object.values(ferry.maps)){
    for(const x of [0,240]) for(const y of [0,144])
      assert.deepEqual(camera(map,{x,y}),{x:x?96:0,y:y?16:0});
    for(let x=0;x<=240;x++) for(let y=0;y<=144;y++){
      const origin=camera(map,{x,y});
      assert.ok(origin.x>=0 && origin.x+160<=256 && origin.y>=0 && origin.y+144<=160);
      assert.ok(x>=origin.x && x+16<=origin.x+160 && y>=origin.y && y+16<=origin.y+144);
    }
  }
});

test('walking onto the bridge scrolls one pixel for each pixel walked',()=>{
  for(let x=80;x<=160;x++){
    const origin=camera(ferry.maps.river,{x,y:80});
    assert.deepEqual(origin,{x:x-72,y:16});
  }
});
