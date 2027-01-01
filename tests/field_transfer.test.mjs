import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {lcdComparison} from './lcd-helper.mjs';
import {arrivalSprites,loadLeaderTiles,loadNpcTiles,loadSharedTiles,
  animateTerrainRow,initialField,northExitFrame,openingField,fieldTransfer,fieldCamera,advanceCamera,placeBackground,loadTerrainTiles} from '../docs/reference/field.mjs';
import {drawTiles} from '../docs/viewer/terrain.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeBackground,nativeTransfers} from './talk-helper.mjs';

function checkNative(t,files,cases){
  const input=[],expected=[];
  for(const {id,player,saved=[0,0,0,0],result} of cases){
    const address=files.get('maps/'+id+'.json').address;
    input.push(Buffer.of(address&255,address>>8,player.x,player.y,player.direction,...saved,result.event.type,result.event.number));
    const next=parseInt(result.id,16);
    expected.push(Buffer.of(1,next&255,next>>8,result.player.x,result.player.y,result.player.direction,
      result.camera.x,result.camera.y,+result.skipTerrainLoad,...result.saved));
  }
  assert.deepEqual(nativeTransfers(t,files,input),Buffer.concat(expected));
}

test('Numbered events ignore occupancy, follow edited targets and preserve the saved return',t=>{
  const bank=new Uint8Array(16384);
  bank.set([0x34,0x52,0x82,0xc3],1024+4*7);
  const event={source:'地形',index:2,type:6,number:7};
  const files=new Map([['banks/07.bin',bank],['events/5100.json',[{...event,source:'NPC',number:0},event]],
    ['events/5234.json',[{...event,number:255}]],['maps/5100.json',{address:0x5100}],['maps/5234.json',{address:0x5234}]]);
  const field={cells:new Uint8Array(4096)},player={x:17,y:26,direction:3};
  assert.equal(fieldTransfer(files,'5100',field,player),null);
  field.cells.fill(0xe2);
  const result=fieldTransfer(files,'5100',field,player);
  assert.deepEqual(result.player,{x:2,y:3,direction:2});
  assert.equal(result.skipTerrainLoad,true);
  assert.deepEqual([result.camera.x,result.camera.y],[253,255]);
  assert.equal(fieldTransfer(files,'5234',field,result.player),null);
  const back=fieldTransfer(files,'5234',field,result.player,result.saved);
  assert.equal(back.id,'5100');
  assert.deepEqual(back.player,{x:17,y:27,direction:2});
  assert.deepEqual(back.saved,result.saved);
  checkNative(t,files,[{id:'5100',player,result},{id:'5234',player:result.player,saved:result.saved,result:back}]);
  event.type=1;
  assert.equal(fieldTransfer(files,'5100',field,player),null);
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: enter the north exit and reload the background from Files',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project,field=openingField(files),camera=fieldCamera(field.player);
  const bg=new Uint8Array(1024).fill(255);
  placeBackground(bg,field.terrain,camera);
  for(let i=0;i<=16;i++){
    const edge=advanceCamera(camera,i===0?2:0);
    if(edge)placeBackground(bg,field.terrain,edge);
  }
  const player={x:camera.x+5,y:camera.y+4,direction:1};
  const result=fieldTransfer(files,'4833',field,player);
  assert.deepEqual([result.index,result.event.type,result.event.number,result.id],[0,5,0x12,'489D']);
  assert.deepEqual(result.player,{x:30,y:25,direction:1});
  assert.equal(result.skipTerrainLoad,false);
  checkNative(t,files,[{id:'4833',player,result}]);
  const terrain=drawTiles(files.get('maps/'+result.id+'.json').terrain,new Uint8Array(32));
  const tiles=new Uint8Array(8192);
  assert.ok(loadTerrainTiles(files,result.id,tiles));
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const mem=new Uint8Array(gb.memory.buffer);
  mem.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=mem.subarray(gb.work_ram(),gb.work_ram()+8192);
  const v=mem.subarray(gb.video_ram(),gb.video_ram()+8192);
  const checks=[],rows=[];
  const partial=bg.slice();
  for(let f=1;f<=12955;f++){
    const keys=f<=12840?openingButtons(f):f<12878?64:0;
    if(f<12879){assert.ok(gb.frame(keys));continue;}
    gb.begin_frame(keys);
    let pc;
    while((pc=gb.step())>=0){
      if(pc===0x1fa3){
        checks.push(f);
        assert.deepEqual(v.slice(0x1000,0x1800),tiles.slice(0x1000,0x1800));
      }
      if(pc===0x20db){
        checks.push(f);
        assert.deepEqual(v.slice(0x1800,0x1c00),bg);
        assert.deepEqual([...r.slice(0x449,0x44b)],[0,0x98]);
        const before=bg.slice();
        placeBackground(bg,terrain,result.camera);
        assert.deepEqual(nativeBackground(t,terrain,[{...result.camera,before}]),Buffer.from(bg));
      }
      if(pc===0x2177){
        const j=rows.length;
        rows.push(f);
        placeBackground(partial,terrain,{x:result.camera.x,y:result.camera.y+j,offset:j*64,strip:'row'});
        assert.deepEqual(v.slice(0x1800,0x1c00),partial,'row '+j);
      }
      if(pc===0x2103){
        checks.push(f);
        assert.deepEqual(v.slice(0x1800,0x1c00),bg);
        assert.deepEqual([...mem.slice(gb.lcd_registers()+2,gb.lcd_registers()+4)],[result.camera.scy,result.camera.scx]);
      }
    }
    if(f===12879){
      assert.deepEqual([...r.slice(0x442,0x444)],[result.event.number,result.event.type]);
      assert.deepEqual([...r.slice(0x316,0x31a)],result.saved);
      assert.equal(r[0x2a5]+256*r[0x2a6],parseInt(result.id,16));
      assert.deepEqual([r[0x42c],r[0x42d],r[0x436]],[result.camera.x,result.camera.y,result.player.direction]);
    }
  }
  assert.deepEqual(rows,Array.from({length:9},(_,i)=>12926+i));
  assert.deepEqual(checks,[12903,12925,12934]);
});

// Peanut-GB d0bcca7 line 1766 compares mapped shades for OBJ priority.
// The departure has only the four non-overlapping leader sprites. Check each
// aliased pixel against the raw trace before computing the color-index result.
function departurePriority(shades,vram,oam,palette){
  const color=(tile,x,y)=>{
    const p=tile*16+2*(y&7),shift=7-(x&7);
    return ((vram[p]>>shift)&1)|(((vram[p+1]>>shift)&1)<<1);
  };
  const shade=index=>(palette>>(2*index))&3;
  let differences=0;
  for(let i=0;i<16;i+=4){
    const flags=oam[i+3];
    assert.ok(flags&128);
    for(let dy=0;dy<8;dy++)for(let dx=0;dx<8;dx++){
      const x=oam[i+1]-8+dx,y=oam[i]-16+dy;
      const id=vram[0x1800+32*((y+32)>>3)+((x+8)>>3)];
      const bg=color(id<128?id+256:id,x+8,y+32);
      if(!bg||shade(bg)!==shade(0))continue;
      const obj=color(oam[i+2],flags&32?7-dx:dx,flags&64?7-dy:dy);
      if(!obj||shade(obj)===shade(bg))continue;
      assert.equal(shades[y*160+x],shade(obj));
      shades[y*160+x]=shade(bg);
      differences++;
    }
  }
  return differences;
}

test('Rev 0: walk back through 06:CF and contrast saved return and tile reuse',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  const {files}=project,bank=files.get('banks/07.bin');
  const out=fieldTransfer(files,'4833',openingField(files),{x:31,y:18,direction:1});
  const field=initialField(files,out.id,out.player,new Uint8Array(32),[]);
  const player={x:30,y:27,direction:0};
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const mem=new Uint8Array(gb.memory.buffer);
  mem.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=mem.subarray(gb.work_ram(),gb.work_ram()+8192);
  const v=mem.subarray(gb.video_ram(),gb.video_ram()+8192);
  const regs=mem.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  for(let f=1;f<=12956;f++)assert.ok(gb.frame(f<=12840?openingButtons(f):f<12878?64:0));
  const seed=mem.slice();
  assert.deepEqual([...r.slice(0x316,0x31a)],out.saved);
  const entry=files.get('events/489D.json').find(e=>e.source==='地形'&&e.index===0);
  assert.deepEqual([entry.type,entry.number,bank[0x8a2]],[6,207,207]);
  const originalY=bank[0x73f],lcd=lcdComparison(t);
  const old=new Uint8Array(8192);
  assert.ok(loadTerrainTiles(files,out.id,old));
  assert.ok(loadLeaderTiles(r,files,old));
  assert.ok(loadSharedTiles(files,old));
  assert.ok(loadNpcTiles(files,out.id,old));
  // Two steps south. The final sprite update uses the preceding floor tile.
  placeBackground(old.subarray(0x1800,0x1c00),field.terrain,{...fieldCamera(player),offset:128});
  const layout=files.get('banks/01.bin'),pose={kind:2,base:0x4100};
  const floor=field.terrain[(player.y-1)*64+player.x];
  const departure=arrivalSprites({...field,player},layout,{...pose,priority:field.attributes[floor]&48});
  let oldCursor=0;
  for(let f=12956;f<=12991;f++)oldCursor=animateTerrainRow(old,oldCursor,files.get('maps/'+out.id+'.json').terrainAnimation);
  for(const mode of ['original','saved','reuse']){
    mem.set(seed);
    // Only the two controls change the in-memory image. FF reads C316..C319.
    const saved=out.saved.slice();
    if(mode==='saved'){
      entry.number=bank[0x8a2]=255;
      saved[2]|=128;
      r.set(saved,0x316);
    }
    if(mode==='reuse')bank[0x73f]|=64;
    mem.set(bank,gb.image()+7*16384);
    const result=fieldTransfer(files,out.id,field,player,saved);
    assert.equal(result.id,'4833');
    assert.deepEqual(result.player,{x:31,y:19,direction:mode==='saved'?2:0});
    assert.equal(result.skipTerrainLoad,mode==='reuse');
    checkNative(t,files,[{id:out.id,player,saved,result}]);
    let ptr;
    for(let f=12957;f<=12991;f++)ptr=gb.frame(128);
    assert.equal(r[0x439],oldCursor);
    assert.deepEqual(old.slice(0x1000,0x1800),v.slice(0x1000,0x1800));
    assert.deepEqual([...r.slice(0x442,0x444)],[entry.number,6]);
    assert.deepEqual([...r.slice(0x316,0x31a)],result.saved);
    assert.deepEqual([r[0x2a5]+256*r[0x2a6],r[0x42c],r[0x42d],r[0x436]],
      [0x4833,result.camera.x,result.camera.y,result.player.direction]);
    const counter=r[0x4ff],reuse=result.skipTerrainLoad;
    const last=reuse?51:75,route=reuse?'reuse':'back';
    const next=initialField(files,result.id,result.player,new Uint8Array(32),[]);
    const arrival=arrivalSprites(next,layout,pose);
    const tiles=old.slice();
    if(!reuse){
      assert.ok(loadTerrainTiles(files,result.id,tiles));
      assert.ok(loadNpcTiles(files,result.id,tiles));
    }
    placeBackground(tiles.subarray(0x1800,0x1c00),reuse?field.terrain:next.terrain,result.camera);
    const loads=[],inputs=[],rotations=[];
    let cursor=reuse?oldCursor:0;
    const differences=[];
    for(let i=0;i<=last;i++){
      const expected=northExitFrame(i,counter,route);
      gb.begin_frame(i===0?128:0);
      let pc,dma=0;
      while((pc=gb.step())>=0){
        if(pc===0xff80)dma++;
        if(pc===0x1fa3){
          loads.push(i);
          assert.deepEqual(v.slice(0x1000,0x1800),tiles.slice(0x1000,0x1800));
        }
        if(pc===0x21ea)rotations.push(i);
        if(pc===0x1a43)inputs.push(i);
      }
      assert.equal(dma,+expected.dma);
      assert.equal(gb.dma_page(),expected.page);
      assert.deepEqual([...regs.slice(7,10)],Array(3).fill(expected.palette));
      const {page,palette,destination,npcs}=expected;
      const scy=destination?0:32;
      assert.equal(regs[2],scy);
      const offset=(page-192)*256;
      const sprites=(destination?arrival:departure).slice(offset,offset+160);
      if(!npcs)sprites.fill(0,16);
      assert.deepEqual(sprites,mem.slice(gb.sprite_ram(),gb.sprite_ram()+160));
      if(expected.npcs)cursor=animateTerrainRow(tiles,cursor,files.get('maps/'+result.id+'.json').terrainAnimation);
      const shades=mem.slice(ptr,ptr+160*144);
      if(!destination&&palette)differences.push(departurePriority(shades,old,sprites,palette));
      lcd.check({vram:destination?tiles:old,oam:sprites,scx:8,scy,wy:144,signedTiles:true,
        bgp:palette,obp0:palette,obp1:palette},shades,12992+i);
    }
    assert.deepEqual(differences,[...Array(7).fill(22),...Array(7).fill(27)]);
    // Check all 11 x 9 cells, including the clipped edges of the viewport.
    for(let row=0;row<18;row++){
      const start=0x1800+row*32;
      assert.deepEqual(v.slice(start,start+22),tiles.slice(start,start+22));
    }
    assert.deepEqual(loads,reuse?[]:[22]);
    assert.deepEqual(inputs,[last-1,last]);
    assert.deepEqual(rotations,[last]);
    assert.equal(r[0x439],cursor);
    assert.deepEqual(v.slice(0,0x800),tiles.slice(0,0x800));
    assert.deepEqual(v.slice(0x1000,0x1800),tiles.slice(0x1000,0x1800));
    entry.number=bank[0x8a2]=207;
    bank[0x73f]=originalY;
  }
  lcd.finish(76+76+52);
});
