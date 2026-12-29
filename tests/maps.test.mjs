import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventory, evaluate, openRom} from '../viewer/maps.mjs';

test('Reject wrong size and wrong revision before reading addresses', async () => {
  await assert.rejects(openRom(new Blob([])), /256 KiB/);
  await assert.rejects(openRom(new Blob([new Uint8Array(262144)])), /Rev 0/);
});

test('Shared map, optional bytes, masked coordinates and event, bit condition', () => {
  const bank = new Uint8Array(16384);
  for (let i=0; i<511; i++) bank[i*4+1] = 0x50;
  bank.set([0,0,0,192,0,0,1,0,0,255,128,7,65,130,9,242,255],4096);
  const [map] = inventory(bank);
  assert.equal(map.refs.length,511);
  assert.deepEqual(map.rows,[{number:1, pc:0x500a, x:1, y:2, type:2, event:9, condition:{bit:7}}]);
  assert.equal(evaluate(map.rows,[],[])[0].slot,1);
  assert.equal(evaluate(map.rows,[],{7:true})[0].reason,'条件外');
});

test('Conditional row affects the last available slot', () => {
  const rows = Array.from({length:17}, (_,i)=>({condition:{id:0,min:i?0:3,max:i?15:4}}));
  for (const value of [2,3,4,5]) {
    const result = evaluate(rows,[value],[]);
    assert.equal(result[16].slot, [3,4].includes(value) ? undefined : 16);
  }
});
