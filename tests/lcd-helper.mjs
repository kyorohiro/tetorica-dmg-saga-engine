import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {raster} from '../docs/engine/video.mjs';

const size=160*144;
export function lcdComparison(t){
  const input=[],expected=[],frames=[];
  function compare(actual,reference,frame,renderer){
    const i=reference.findIndex((value,p)=>actual[p]!==value);
    if(i>=0)assert.fail(renderer+' frame '+frame+' at ('+i%160+','+Math.floor(i/160)+') expected '+reference[i]+' got '+actual[i]);
  }
  return {
    check(v,shades,frame){
      const {scx,scy,wy,vram,oam,signedTiles,bgp,obp0,obp1}=v;
      const rgba=raster({...v,bg:vram.subarray(0x1800),win:vram.subarray(0x1c00)});
      const grey=Buffer.from(shades.map(s=>255-85*s));
      assert.equal(grey.length,size);
      compare(rgba.filter((_,i)=>i%4===0),grey,frame,'JS');
      frames.push(frame);
      expected.push(grey);
      input.push(Buffer.of(scx,scy,wy),vram.slice(),Buffer.from(oam),Buffer.of(+signedTiles,bgp,obp0,obp1));
    },
    finish(count){
      assert.equal(frames.length,count);
      const dir=mkdtempSync(join(tmpdir(),'field-lcd-')),bin=join(dir,'lcd');
      t.after(()=>rmSync(dir,{recursive:true,force:true}));
      execFileSync('cc',['-std=c99','-Wall','-Wextra','-Werror','-Iengine','engine/video.c','tests/field_raster.c','-o',bin]);
      const result=execFileSync(bin,['dmg'],{input:Buffer.concat(input),maxBuffer:size*count+1024,timeout:15000});
      assert.equal(result.length,size*count);
      expected.forEach((ref,i)=>compare(result.subarray(size*i,size*(i+1)),ref,frames[i],'C'));
    }
  };
}
