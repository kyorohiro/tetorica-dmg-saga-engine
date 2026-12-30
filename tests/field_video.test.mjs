import test from 'node:test';
import assert from 'node:assert/strict';
import {tiles,video,raster} from '../docs/engine/video.mjs';
import {renderer} from '../docs/engine/draw.mjs';
import {start,input} from '../docs/engine/field.mjs';
import {ferry} from '../docs/engine/ferry.mjs';

function palette(){
  const v=video(), sheet=tiles(4,1);
  for(let i=0;i<4;i++) sheet.box(i*8,0,8,8,i);
  v.upload(sheet);
  return v;
}
const grey=(pixels,x,y)=>pixels[(y*160+x)*4];

test('2bpp rows store low plane first, most significant bit at left',()=>{
  const sheet=tiles(2,2);
  for(let i=0;i<8;i++) sheet.box(8+i,15,1,1,i%4);
  assert.deepEqual([...sheet.data.slice(62)],[0x55,0x33]);
  assert.ok(sheet.data.slice(0,62).every(b=>b===0));
});

test('BG, Window and OBJ share unsigned tile IDs without wrapping',()=>{
  const v=video(), sheet=tiles(16,16);
  for(let i=0;i<256;i++) sheet.data[i*16]=i;
  v.mapTiles(v.bg,sheet);
  v.mapTiles(v.win,sheet);
  assert.equal(v.tileCount,256);
  assert.equal(v.vram[0x1800+15*32+15],255);
  assert.equal(v.vram[0x1c00+15*32+15],255);
  assert.equal(v.upload(tiles(1,1))[0],0);
  const extra=tiles(1,1);
  extra.box(0,0,1,1,2);
  assert.throws(()=>v.upload(extra),RangeError);
  assert.throws(()=>v.mapTiles(v.bg,tiles(33,1)),RangeError);
});

test('scroll wraps both axes and Window starts at screen x=0, y=WY',()=>{
  const v=palette();
  v.bg[1023]=3;
  v.bg[0]=1;
  v.win[0]=2;
  v.scx=v.scy=255;
  v.wy=100;
  const p=raster(v);
  assert.equal(grey(p,0,0),0);
  assert.equal(grey(p,1,1),170);
  assert.equal(grey(p,0,100),85);
  assert.equal(grey(p,8,100),255);
});

test('OAM admits 40 entries and selects ten per line before testing transparency',()=>{
  const v=palette();
  for(let i=0;i<10;i++) v.object(i,i*8,0,0);
  v.object(39,80,1,3);
  assert.deepEqual([...v.oam.slice(-4)],[17,88,3,0]);
  assert.throws(()=>v.object(40,0,0,3),RangeError);
  const p=raster(v);
  assert.equal(grey(p,80,7),255);
  assert.equal(grey(p,80,8),0);
});

test('OBJ priority uses X then OAM order before BG masking',()=>{
  const v=palette();
  v.bg[0]=1;
  v.object(0,4,0,3);
  v.object(1,3,0,2,128);
  v.object(2,3,0,3);
  v.object(3,2,0,0);
  const p=raster(v);
  assert.equal(grey(p,4,0),170);
  assert.equal(grey(p,8,0),85);
  assert.equal(grey(p,11,0),0);
});

test('walking reuses tiles, dialogue preserves terrain, and giving the pass updates BG',()=>{
  const build=renderer(ferry),s=start(ferry);
  const initial=build(s), bg=initial.bg.slice(), pos=initial.scx;
  assert.equal(build(s,{x:s.x*16+1,y:s.y*16}),initial);
  assert.equal(initial.scx,pos+1);
  assert.equal(initial.wy,144);
  input(ferry,s,'action');
  const talk=build(s);
  assert.equal(talk.wy,100);
  assert.deepEqual(talk.bg,bg);
  input(ferry,s,'action');
  assert.notDeepEqual(build(s).bg,bg);
  for(const [name,map] of Object.entries(ferry.maps)){
    for(const [op,text] of ferry.scripts[map.npc.script]){
      if(op==='SAY') assert.ok(build({...s,map:name,dialogue:text}).tileCount<=256);
    }
  }
});

test('all four directions alternate feet using only OAM tile IDs',()=>{
  const s=start(ferry),build=renderer(ferry);
  const v=build(s),data=v.vram.slice();
  for(const facing of ['up','down','left','right']){
    s.facing=facing;
    const poses=[0,1,2,0].map(stride=>{
      assert.equal(build(s,{x:80,y:80,stride}),v);
      return raster(v);
    });
    assert.deepEqual(poses[0],poses[3]);
    assert.notDeepEqual(poses[1],poses[0]);
    assert.notDeepEqual(poses[2],poses[1]);
    assert.deepEqual(v.vram,data);
  }
});
