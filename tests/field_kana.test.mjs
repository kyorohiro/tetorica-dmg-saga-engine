import test from 'node:test';
import assert from 'node:assert/strict';
import {ferry} from '../docs/engine/ferry.mjs';
import {layout} from '../docs/engine/kana.mjs';

test('voicing and semi-voicing occupy the tile above the same base kana',()=>{
  const base=layout('は')[0];
  const [ba,voice,pa,semi]=layout('ば\nぱ');
  assert.deepEqual(ba,base);
  assert.deepEqual(pa,{...base,y:base.y+16});
  assert.equal(voice.y,ba.y-8);
  assert.equal(semi.y,pa.y-8);
  assert.equal(voice.x,ba.x);
  assert.equal(semi.x,pa.x);
  assert.notEqual(voice.bits,semi.bits);
  assert.deepEqual(layout('は\u3099は\u309a'),layout('ばぱ'));
  assert.equal(layout('がか')[2].x,base.x+8);
});

test('every ferry SAY fits the window, including marks and the final column',()=>{
  const sayings=Object.values(ferry.scripts).flat().filter(([op])=>op==='SAY');
  assert.equal(sayings.length,6);
  for(const [,text] of sayings){
    const used=new Set();
    for(const {x,y,bits} of layout(text)){
      assert.ok(x>=8 && x+8<=144 && y>=104 && y+8<=136);
      assert.match(bits,/^[0-7][0-9a-f](?:[0-7][0-9a-f]){6,7}$/);
      assert.ok(!used.has(y*160+x));
      used.add(y*160+x);
    }
  }
  assert.equal(layout('あ'.repeat(16)+'ぱ').at(-1).x,136);
  assert.throws(()=>layout('あ'.repeat(18)),RangeError);
  assert.throws(()=>layout('あ\nい\nう'),RangeError);
  assert.throws(()=>layout('灯台'),/Unsupported/);
});
