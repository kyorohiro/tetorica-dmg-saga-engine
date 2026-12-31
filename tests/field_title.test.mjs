import assert from 'node:assert/strict';
import test from 'node:test';
import {drawTitle,drawHomecoming} from '../docs/engine/title.mjs';

function render(draw){
  const colors=['#000','#555','#aaa','#fff'];
  const pixels=new Uint8Array(160*144).fill(255);
  draw({fillRect(x,y,w,h){
    const shade=colors.indexOf(this.fillStyle);
    assert.ok(shade>=0);
    assert.ok([x,y,w,h].every(Number.isInteger));
    assert.ok(x>=0&&y>=0&&w>0&&h>0&&x+w<=160&&y+h<=144);
    for(let row=y;row<y+h;row++) pixels.fill(shade,row*160+x,row*160+x+w);
  }});
  assert.deepEqual([...new Set(pixels)].sort(),[0,1,2,3]);
  return pixels;
}

test('the title lighthouse lights up at the ending, with a stable dialogue during the crossing',()=>{
  const title=render(ctx=>drawTitle(ctx,0,false));
  const end=render(ctx=>drawHomecoming(ctx));
  const lamp=40*160+106;
  assert.equal(title[lamp],1);
  assert.equal(end[lamp],3);
  for(const t of [0,0.125,0.375,0.5,0.875,1]){
    const frame=render(ctx=>drawHomecoming(ctx,t));
    assert.deepEqual(frame.slice(100*160),end.slice(100*160));
    if(t===1) assert.deepEqual(frame,end);
    else assert.notDeepEqual(frame,end);
  }
});
