import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {lcdComparison} from './lcd-helper.mjs';
import {openingTerrainClock,terrainFrame,fieldCamera,advanceCamera,openingField,placeBackground,loadTerrainTiles,animateTerrainRow,loadNpcTiles,loadSharedTiles,loadLeaderTiles,drawLeaderSprites,drawNpcSprites,scrollNpcSprites,prepareSpritePage} from '../docs/reference/field.mjs';
import {openingInput,sampleInput,requestTalk} from '../docs/reference/talk.mjs';
import {openingButtons} from '../docs/reference/opening.mjs';
import {importProject} from '../docs/reference/project.mjs';
import {nativeBackground,nativePages,nativeTerrainTiles} from './talk-helper.mjs';

function packet(r){
  const page=r[0x7df],start=(page-0xc0)*256;
  return Buffer.from([page,r[0x4ff],...r.subarray(start,start+160)]);
}

test('Page selection wraps, clips at Y 90 and can preserve the last four sprites',t=>{
  const frames=[],expected=[];
  for(const counter of [15,31,255])for(const mode of [0,1]){
    const r=new Uint8Array(8192);
    r[0x4ff]=counter;r[0x7de]=1;
    r.fill(11,0xc00,0xca0);
    for(const i of [0,256]){
      r.set([89,90,91,92,90,93,94,95],i);
      r[i+144]=i?3:4;
    }
    frames.push(Uint8Array.of(0,0,0,1,mode),r.slice());
    assert.equal(prepareSpritePage(r,mode),0xcc);
    assert.equal(r[0x4ff],(counter+1)&255);
    assert.deepEqual([...r.slice(0xc00,0xc08)],[89,90,91,92,0,93,94,95]);
    assert.equal(r[0xc90],mode?11:counter===15?3:4);
    expected.push(packet(r));
  }
  assert.deepEqual(nativePages(t,new Uint8Array(1024),frames),Buffer.concat(expected));
});

const rom='w/roms/SaGa2.gb',wasm='w/build/opening_trace.wasm';
test('Rev 0: compare prepared pages with DMA through walking, wrap and dialogue',
  {skip:!existsSync(rom)||!existsSync(wasm)},async t=>{
  const project=await importProject(new Blob([readFileSync(rom)]));
  Object.assign(project.files.get('npc/4833.json')[0],{x:32,y:20});
  const bank=project.files.get('banks/01.bin');
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(project.assemble(),gb.image());
  assert.ok(gb.boot());
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  const scroll=memory.subarray(gb.scroll_shadow(),gb.scroll_shadow()+2);
  const oam=memory.subarray(gb.sprite_ram(),gb.sprite_ram()+160);
  const frames=[],expected=[],skips=[],switches=[];
  const regs=memory.subarray(gb.lcd_registers(),gb.lcd_registers()+12);
  const video=memory.subarray(gb.video_ram(),gb.video_ram()+8192);
  const lcd=lcdComparison(t);
  let ptr,displayed;
  let input,model,args,pending,lastPage,seed,leader;
  const updates=[],speeds=[],terrainRequests=[],terrainExpected=[];
  const terrain=new Uint8Array(8192);
  assert.ok(loadTerrainTiles(project.files,'4833',terrain));
  const set=project.files.get('maps/4833.json').terrain.set;
  const field=openingField(project.files);
  const bg=new Uint8Array(1024).fill(255),requests=[];
  function place(args){
    requests.push({...args,before:bg.slice()});
    placeBackground(bg,field.terrain,args);
  }
  const camera=fieldCamera(field.player),{x,y}=camera;
  place({x,y});
  const clock=openingTerrainClock(),inputState=openingInput();
  let cursor=0;
  function renderLeader(){
    input=r.slice();
    for(const i of [0x42e,0x42f,0x430,0x431,0x432,0x433,0x436,0x437,0x43b,0x45b])input[i]=leader[i];
    for(const i of [0,256])input.fill(0xee,i,i+16);
    model=input.slice();
    assert.ok(drawLeaderSprites(model,bank));
    for(const i of [0,256])assert.deepEqual(model.slice(i,i+16),r.slice(i,i+16));
  }
  for(let f=1;f<=12960;f++){
    const buttons=openingButtons(f,12908);
    if(f<12802){ptr=gb.frame(buttons);assert.ok(ptr);continue;}
    if(f>=12863){
      const edge=advanceCamera(camera,f===12863?1:0);
      if(edge)place(edge);
    }
    gb.begin_frame(buttons);
    const animate=f>=12857&&terrainFrame(clock,{talk:requestTalk(inputState,sampleInput(inputState,buttons))});
    const mode=project.files.get('maps/4833.json').terrainAnimation;
    if(animate){
      speeds.push(mode);
      cursor=animateTerrainRow(terrain,cursor,mode);
    }
    let pc,transfers=0,calls=0;
    while((pc=gb.step())>=0){
      if(pc===0x21ea){
        calls++;
        assert.equal(r[0x456],mode);
      }
      if(pc===0x221c){
        assert.deepEqual(terrain.subarray(0x17c0,0x1800),video.subarray(0x17c0,0x1800),'rotation frame '+f);
      }
      if(pc===0x2103)assert.deepEqual(bg,video.slice(0x1800,0x1c00),'initial view');
      if(f<12863)continue;
      if(pc===0xff80&&f>12863){
        transfers++;
        displayed=pending.subarray(2);
        assert.equal(gb.dma_page(),pending[0]);
        assert.deepEqual(Buffer.from(oam),pending.subarray(2),'OAM frame '+f);
        if(lastPage!==pending[0])switches.push([f,pending[0]]);
        lastPage=pending[0];
      }
      if(pc===0x29e2){leader=r.slice();updates.push(f);}
      if(pc===0x344b){
        renderLeader();
        drawNpcSprites(model,bank);
      }
      if(pc===0x35dc){
        assert.deepEqual([...scroll],[camera.scy,camera.scx]);
        args=Uint8Array.of(3,camera.scy,camera.scx,0,0);
        scrollNpcSprites(model,camera.scy,camera.scx);
      }
      if(pc===0x6b0){
        if(!seed)seed=memory.slice();
        if(!input){renderLeader();args=Uint8Array.of(2,0,0,0,0);}
        args[3]=r[0x7de];args[4]=memory[gb.display_mode()];
        frames.push(args,input);
        model[0x7de]=args[3];
        prepareSpritePage(model,args[4]);
        pending=packet(model);
        expected.push(pending);
        input=model=args=undefined;
      }
      if(pc===0x6f0)assert.deepEqual(packet(r),pending,'prepared frame '+f);
    }
    assert.equal(calls,+animate);
    if(animate)assert.equal(cursor,r[0x439]);
    if(f>12863){
      assert.ok([0xc3,0xe3].includes(regs[0]));
      assert.equal(regs[11],7);
      const vram=video.slice();
      assert.deepEqual(bg,video.slice(0x1800,0x1c00),'BG frame '+f);
      vram.set(bg,0x1800);
      vram.set(terrain.subarray(0x1000,0x1800),0x1000);
      assert.deepEqual(vram.subarray(0x1000,0x1800),video.subarray(0x1000,0x1800),'terrain frame '+f);
      terrainRequests.push(Buffer.of(set,speeds.length,...speeds));
      terrainExpected.push(Buffer.of(cursor),video.slice(0x1000,0x1800));
      // Do not inherit any sprite tiles, including the unused sixth slot.
      vram.fill(0,0,0x800);
      assert.ok(loadNpcTiles(project.files,'4833',vram));
      assert.ok(loadSharedTiles(project.files,vram));
      assert.ok(loadLeaderTiles(r,project.files,vram));
      assert.deepEqual(vram.subarray(256,0x600),video.subarray(256,0x600));
      assert.deepEqual(vram.subarray(0x700,0x800),video.subarray(0x700,0x800));
      assert.deepEqual(vram.subarray(0,256),video.subarray(0,256));
      assert.deepEqual([regs[2],regs[3]],[camera.lcdY,camera.lcdX]);
      lcd.check({vram,oam:displayed,scx:camera.lcdX,scy:camera.lcdY,wy:regs[0]&32?regs[10]:144,
        signedTiles:true,bgp:regs[7],obp0:regs[8],obp1:regs[9]},memory.subarray(ptr,ptr+160*144),f);
    }
    if(f>12863&&!transfers)skips.push(f);
    else if(f>12863)assert.equal(transfers,1);
  }
  lcd.finish(97);
  assert.equal(requests.length,2);
  assert.deepEqual(nativeBackground(t,field.terrain,requests),Buffer.concat([requests[1].before,bg]));
  assert.ok(speeds.length>0&&speeds.length<256);
  assert.deepEqual(nativeTerrainTiles(t,project.files,terrainRequests),Buffer.concat(terrainExpected));
  assert.deepEqual(updates,[12863,...Array.from({length:32},(_,i)=>12879+i)]);
  assert.deepEqual(switches,[[12864,192],[12869,193],[12885,192],[12901,193],[12911,204]]);
  assert.deepEqual(skips,[12912,12913]);
  assert.equal(expected.length,98);
  // Re-enter the same page preparation with controlled shadow buffers.
  for(const counter of [15,31,255])for(const mode of [0,1]){
    memory.set(seed);
    memory[gb.display_mode()]=mode;
    r[0x4ff]=counter;r[0x7de]=1;
    r.fill(11,0xc00,0xca0);
    for(const i of [0,256]){
      for(let j=0;j<160;j++)r[i+j]=(j*17+i/256)&255;
      r[i]=89;r[i+4]=90;
    }
    frames.push(Uint8Array.of(0,0,0,1,mode),r.slice());
    const copy=r.slice();
    prepareSpritePage(copy,mode);
    let pc;
    do{
      pc=gb.step();
      assert.ok(pc>=0);
    }while(pc!==0x6f0);
    assert.deepEqual(packet(copy),packet(r));
    expected.push(packet(r));
  }
  assert.deepEqual(nativePages(t,bank,frames),Buffer.concat(expected));
});

test('Rev 0: leader layout, tile offset, priority and hiding in four directions',
  {skip:!existsSync(rom)||!existsSync(wasm)},t=>{
  const image=readFileSync(rom),bank=image.subarray(0x4000,0x4400);
  const gb=new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm))).exports;
  gb._initialize();
  const memory=new Uint8Array(gb.memory.buffer);
  memory.set(image,gb.image());
  assert.ok(gb.boot());
  const r=memory.subarray(gb.work_ram(),gb.work_ram()+8192);
  for(let f=1;f<=12840;f++)assert.ok(gb.frame(openingButtons(f)));
  const ready=memory.slice(),frames=[],expected=[],dirs=[];
  function until(target){
    for(;;){
      const pc=gb.step();
      assert.ok(pc>=0);
      if(pc===target)return;
    }
  }
  for(const button of [128,64,32,16]){
    memory.set(ready);
    for(let f=12841;f<12863;f++)assert.ok(gb.frame(button));
    gb.begin_frame(button);
    until(0x29e2);
    dirs.push(r[0x436]);
    const seed=memory.slice();
    function compare(kind,alternate,layer,hidden){
      memory.set(seed);
      r.set([252,240,0x12,kind,0x80,0x40],0x42e);
      r[0x437]=alternate;r[0x43b]=layer;r[0x45b]=hidden;
      for(const i of [0,256])r.fill(0xee,i,i+16);
      const input=r.slice(),model=input.slice();
      assert.ok(drawLeaderSprites(model,bank));
      until(hidden?0x2a5c:0x2a4c);
      for(const page of [0,1]){
        const i=page*256;
        assert.deepEqual(model.slice(i,i+16),r.slice(i,i+16));
        input[0x4ff]=page*16;
        frames.push(Uint8Array.of(2,0,0,0,0),input.slice());
        expected.push(Buffer.from([0xc0+page,page*16+1,...r.slice(i,i+160)]));
      }
    }
    for(const kind of [0,1,2,3])for(const alternate of [0,1]){
      for(const layer of [0,16,32,48])compare(kind,alternate,layer,0);
    }
    compare(2,1,48,1);
  }
  assert.deepEqual(dirs.sort(),[0,1,2,3]);
  assert.deepEqual(nativePages(t,bank,frames),Buffer.concat(expected));
});

test('Leader uses a byte-wide direction offset and rejects unknown layout addresses',t=>{
  const bank=new Uint8Array(1024),r=new Uint8Array(8192);
  r.set([8,16,0x12,1,0xe0,0x40],0x42e);
  r[0x436]=1;r[0x43b]=32;
  bank.set([1,2,3,4,5,6,7,8]);
  assert.ok(drawLeaderSprites(r,bank));
  assert.deepEqual([...r.slice(0,4)],[33,12,38,136]);
  assert.deepEqual([...r.slice(256,260)],[34,11,39,135]);
  const frames=[],expected=[];
  for(const counter of [0,16]){
    r[0x4ff]=counter;
    const input=r.slice();
    for(const i of [0,256])input.fill(0xee,i,i+16);
    frames.push(Uint8Array.of(2,0,0,0,0),input);
    prepareSpritePage(r,0);
    expected.push(packet(r));
  }
  assert.deepEqual(nativePages(t,bank,frames),Buffer.concat(expected));
  r[0x433]=0x44;
  const snapshot=r.slice();
  assert.equal(drawLeaderSprites(r,bank),false);
  assert.deepEqual(r,snapshot);
});

test('Signed BG tile IDs, transparent OBJ, priority before palette mapping and both flips',t=>{
  const lcd=lcdComparison(t),vram=new Uint8Array(8192),oam=new Uint8Array(160);
  // BG index 0 uses $9000. Colors 0 and 1 deliberately map to the same shade.
  vram[0x1000]=0x40;
  vram[0]=0xc0;
  oam.set([16,8,0,0x80,16,16,0,0x70]);
  const shades=new Uint8Array(160*144);
  shades[0]=2;
  shades[7*160+14]=shades[7*160+15]=3;
  lcd.check({vram,oam,scx:0,scy:0,wy:144,signedTiles:true,bgp:0xe0,obp0:8,obp1:12},shades,0);
  lcd.finish(1);
});
