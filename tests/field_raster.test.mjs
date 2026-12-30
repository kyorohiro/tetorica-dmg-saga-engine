import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ferry} from '../docs/engine/ferry.mjs';
import {start,input} from '../docs/engine/field.mjs';
import {renderer,walkPose} from '../docs/engine/draw.mjs';
import {video,raster} from '../docs/engine/video.mjs';

function* walk(){
  const s=start(ferry),draw=renderer(ferry);
  yield ['start',draw(s)];
  const repeat=(k,n)=>Array(n).fill(k);
  const route=[...repeat('action',5),'down','up',...repeat('right',19),'up',
    ...repeat('action',4),...repeat('left',19),'up','action','action'];
  let foot=0;
  for(const [i,key] of route.entries()){
    const {map,x,y}=s;
    input(ferry,s,key);
    const label=i+' '+key+' '+s.map;
    if(s.map===map && (x!==s.x || y!==s.y)){
      foot=1-foot;
      for(let p=1;p<16;p++){
        yield [label+' +'+p,draw(s,walkPose({x,y},s,p,foot))];
      }
    }
    yield [label,draw(s)];
  }
  assert.equal(s.flags.report,true);
}

function* edges(){
  const v=video();
  for(let i=0;i<v.vram.length;i++) v.vram[i]=(i*37+(i>>3))&255;
  v.scx=255;
  v.scy=249;
  for(let i=0;i<40;i++){
    const x=[-7,3,2,2,6,154,159,70,75,96,123,132][i%12];
    v.object(i,x,Math.floor(i/12)*47-1,i+1,(i%8)<<5);
  }
  for(const wy of [0,1,100,143,144,255]){
    v.wy=wy;
    yield ['overlap, flip, clipping and wrap WY='+wy,v];
  }
}

const cc=process.env.CC||'cc';
test('C99 raster matches JS at every field pixel',{
  skip:spawnSync(cc,['--version']).error?.code==='ENOENT'?'needs a C compiler':false
},t=>{
  const dir=mkdtempSync(join(tmpdir(),'field-video-'));
  try {
    const bin=join(dir,'raster');
    execFileSync(cc,['-std=c99','-Wall','-Wextra','-Werror','-Iengine',
      'engine/video.c','tests/field_raster.c','-o',bin]);
    const pixels=160*144, frames=[];
    function capture([label,v]){
      // Copy now: the field reuses OAM during scrolling.
      const data=Buffer.concat([Buffer.from([v.scx,v.scy,v.wy]),v.vram,v.oam]);
      frames.push({label,data,rgba:raster(v)});
    }
    for(const frame of walk()) capture(frame);
    const fieldCount=frames.length;
    for(const frame of edges()) capture(frame);
    const size=frames.length*pixels;
    const output=execFileSync(bin,[],{input:Buffer.concat(frames.map(f=>f.data)),maxBuffer:size+1024});
    assert.equal(output.length,size);
    frames.forEach(({label,rgba},index)=>{
      for(let p=0;p<pixels;p++){
        const c=output[index*pixels+p], j=p*4;
        if(c!==rgba[j] || c!==rgba[j+1] || c!==rgba[j+2] || rgba[j+3]!==255)
          assert.fail(label+' at ('+p%160+','+Math.floor(p/160)+') C='+c+' JS='+rgba.slice(j,j+4));
      }
    });
    t.diagnostic(fieldCount+' field frames, '+(frames.length-fieldCount)+' edge cases, '+size+' pixels');
  } finally {rmSync(dir,{recursive:true,force:true});}
});
