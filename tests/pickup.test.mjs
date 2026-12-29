import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {inventory} from '../docs/viewer/maps.mjs';
import {pickup} from '../docs/viewer/pickup.mjs';

const file='w/roms/SaGa2.gb';
test('Local pickup names decode for all populated boxes and flags hide acquisition rules',{skip:!existsSync(file)},()=>{
  const rom=readFileSync(file);
  const rows=inventory(rom.subarray(0x1c000,0x20000)).flatMap(m=>m.rows);
  const bits=new Uint8Array(256);
  let named=0,empty=0,finite=0,special=0,exempt=0;
  for(const row of rows){
    const info=pickup(rom,row,bits);
    if(!info) continue;
    if(row.event===255){
      assert.equal(info.label,'空の宝箱');
      empty++;
    }else{
      assert.match(info.label,/^(アイテム|秘宝) · \S/);
      assert.ok(!info.label.includes('[$'));
      named++;
    }
    if(row.type===9 && row.event!==255){
      if(info.detail.includes('初期使用回数')) finite++;
      if(info.detail.includes('初期値 $FE')) special++;
      if(info.detail.includes('半減対象外')) exempt++;
      assert.ok(!info.detail.includes('254回'));
    }else assert.ok(!info.detail.includes('判定 0C:'));
    bits[row.condition.bit]=1;
    assert.match(pickup(rom,row,bits).detail,/再配置されません。$/);
    bits[row.condition.bit]=0;
  }
  assert.deepEqual([finite,special,exempt],[76,17,20]);
  assert.deepEqual([named,empty],[115,12]);
});
