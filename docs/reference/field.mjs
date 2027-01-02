import {spriteLayout} from '../viewer/sprites.mjs';
import {drawTiles} from '../viewer/terrain.mjs';
import {evaluate,exits,hex,savePosition} from '../viewer/maps.mjs';

// Static placement before the first field update. No cartridge or CPU input.
export function initialField(files,id,player,state,flags){
  const map=files.get('maps/'+id+'.json');
  const terrain=drawTiles(map.terrain,state);
  const cells=terrain.slice();
  const links=exits(map,terrain);
  if(links.length>32)throw RangeError('イベント番号が32件を超えています');
  for(const {x,y,index,layer} of links)cells[y*64+x]=64|layer|index;
  const actors=evaluate(files.get('npc/'+id+'.json'),state,flags).filter(r=>r.slot);
  for(const {x,y} of [player,...actors]){
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x>=64||y>=64)
      throw RangeError('配置座標が範囲外です');
    cells[y*64+x]|=128;
  }
  return {cells,terrain,links,actors,attributes:map.attributes,player:{...player,remaining:0}};
}

export function openingField(files){
  return initialField(files,'4833',{x:31,y:19,mask:2},new Uint8Array(32),[]);
}

// One accepted input poll, then one call per frame. Ordinary on-foot cells only.
export function stepDown({player:p,cells,attributes},down){
  const at=p.y*64+p.x;
  if(p.remaining){
    if(p.remaining===16)cells[at]|=128;
    if(--p.remaining===0){
      const attr=attributes[cells[at]&31];
      if(!(attr&4))p.mask=[0,2,1,0][attr&3];
      return 'arrived';
    }
    return 'moving';
  }
  if(!down)return 'idle';
  const target=cells[at+64];
  if(target===undefined)return 'unsupported';
  if(target&128)return 'occupied';
  const attr=attributes[target&31];
  if((target&64)||!Number.isInteger(attr)||attr>=128)return 'unsupported';
  if((attr&3)===3||(attr&p.mask))return 'blocked';
  cells[at]&=127;
  p.y++;
  p.remaining=16;
  return 'started';
}

export function openingSample(field){
  const {x,y,remaining,mask}=field.player;
  return [x,y,Number(remaining>0),mask,field.cells[19*64+31],field.cells[20*64+31]];
}

// 3249 through 3274. Selection only, before movement and terrain checks.
// The three random streams advance independently, including empty slot draws.
export function drawNpcMove(ram,table){
  const draw=(address,mask)=>table[++ram[address]&255]&mask;
  if(draw(0xa1,3))return;
  const slot=draw(0xa0,15);
  if(ram[0x600+16*slot]&0xc0)return {slot};
  return {slot,direction:draw(0xc0+slot,3)};
}

// Normal automatic movement only. Call after drawNpcMove, before updating sprites.
const dx=[0,0,-1,1],dy=[1,-1,0,0];
export function requestNpcMove(ram,{slot,direction:d}){
  if(!Number.isInteger(slot)||slot<0||slot>=16||!Number.isInteger(d)||d<0||d>3)return 'excluded';
  const p=0x600+16*slot;
  if(ram[p]&0xc0)return 'excluded';
  if(ram[p+1]||ram[p+3]||ram[p+4])return 'busy';
  const x=ram[p]+dx[d],y=ram[p+2]+dy[d];
  if((x|y)&~63)return 'outside';
  const cell=ram[0x1000+y*64+x];
  if(cell&128)return 'occupied';
  const tile=cell&64?ram[0x500+(cell&31)]:cell;
  const attr=ram[0x520+(tile&31)];
  if(attr&128)return 'blocked';
  if(attr&ram[p+11])return 'layer';
  if(!(attr&4)){
    if((attr&3)===3)return 'layer';
    ram[p+11]=[0,2,1][attr&3];
  }
  ram[p+4]=1;
  ram[p+5]=(ram[p+5]&15)|(d<<6)|(d<<4);
  return 'accepted';
}

// Consume a single accepted request. Do not advance already walking actors here.
export function beginNpcMove(ram,slot){
  const p=0x600+16*slot;
  if(!Number.isInteger(slot)||slot<0||slot>=16||ram[p+4]!==1||ram[p+1]||ram[p+3])return false;
  const d=ram[p+5]>>6,x=ram[p],y=ram[p+2];
  if(((x+dx[d])|(y+dy[d]))&~63)return false;
  ram[p+1]=dx[d];
  ram[p+3]=dy[d];
  ram[p+4]=0;
  const from=0x1000+y*64+x,to=from+dy[d]*64+dx[d];
  ram[from]&=127;
  ram[to]|=128;
  const tile=ram[to]&64?ram[0x500+(ram[to]&31)]:ram[to]&127;
  const attr=ram[0x520+(tile&31)];
  ram[p+6]=(tile&32)!==ram[0x43c]||((attr&4)&&(ram[p+11]&1))?48:attr&48;
  return true;
}

// One ordinary field update. Draw before advancing any slot, even on arrival.
export function npcFrame(ram,table){
  const draw=drawNpcMove(ram,table);
  if(draw)draw.decision=requestNpcMove(ram,draw);
  for(let slot=0;slot<16;slot++){
    const p=0x600+16*slot;
    if((ram[p]&128)||ram[p+2]>=64)continue;
    const axis=ram[p+1]?0:2;
    const delta=(ram[p+axis+1]<<24)>>24;
    if(delta&&Math.abs(delta)<16){
      ram[p+axis+1]+=Math.sign(delta);
      continue;
    }
    if(delta){
      ram[p+axis]=(ram[p+axis]&192)|((ram[p+axis]+Math.sign(delta))&63);
      ram[p+axis+1]=0;
    }
    if(ram[p+4])beginNpcMove(ram,slot);
    else ram[0x1000+64*ram[p+2]+(ram[p]&63)]|=128;
  }
  return draw;
}

// Rev 0 fixed opening. The DIV sample is a boot input, not map data.
// Build movement state only. Inactive slots and old sprite assignments are cleared.
export function openingNpcState(field,div){
  if(!Number.isInteger(div)||div<0||div>255)throw RangeError('DIV');
  const r=placedNpcState(field);
  for(let i=0;i<64;i++)r[0xa0+i]=div+i;
  r[0xa1]++; // one gate draw before 4833 in the fixed opening
  return r;
}

function placedNpcState(field){
  const r=new Uint8Array(8192);
  r.set(field.cells,4096);
  r.set(field.attributes,0x520);
  for(const {index,x,y} of field.links)r[0x500+index]=field.terrain[y*64+x];
  for(let i=0;i<16;i++)r[0x600+16*i]=128;
  for(const a of field.actors){
    const p=0x600+16*(a.slot-1);
    r[p]=a.x|(a.fixed?64:0);
    r[p+2]=a.y;
    r[p+5]=a.direction*0x50+a.pose;
    r[p+8]=a.imageSlot<<4;
    r[p+9]=a.event;
    r[p+10]=a.type;
    const tile=field.terrain[64*a.y+a.x],attr=field.attributes[tile&31];
    r[p+6]=tile&32?48:attr>=192?0:attr&48;
    if(!(attr&132))r[p+11]=[0,2,1,0][attr&3];
    r[p+12]=a.condition.bit??0;
  }
  return r;
}

// Compare movement data only. An empty slot has no defined payload.
// +7 is assigned by the sprite pass and can change with screen position.
export function npcMovementDifference(model,actual){
  for(const [start,end] of [[0xa0,0xa2],[0xc0,0xd0],[0x520,0x540],[4096,8192]]){
    for(let i=start;i<end;i++)if(model[i]!==actual[i])return i;
  }
  for(let p=0x600;p<0x700;p+=16){
    const size=model[p]&128?1:16;
    for(let i=0;i<size;i++)if(i!==7&&model[p+i]!==actual[p+i])return p+i;
  }
}

// 00:344B, before the walking update. $A0 records a candidate with no OAM space.
export function assignNpcSprites(ram){
  const rows=[];
  let offset=16;
  for(let slot=0;slot<16;slot++){
    const p=0x600+slot*16;
    if(ram[p]&128)continue;
    const dx=((ram[p]&63)-ram[0x42c])&255,dy=(ram[p+2]-ram[0x42d])&255;
    if(dx>=11||dy>=9)continue;
    ram[p+7]=offset;
    rows.push({slot,offset,x:(16*dx+ram[p+1])&255,y:(16*(dy+1)+ram[p+3])&255});
    if(offset<160)offset+=16;
  }
  ram[0x47f]=offset;
  return rows;
}

// 00:35DC. Apply after building both sprite buffers, before their transfer.
export function scrollNpcSprites(ram,scrollY,scrollX){
  const direction=ram[0x43d];
  if(!direction)return;
  const horizontal=direction>=3;
  const phase=(horizontal?scrollX+8:scrollY)&15;
  const delta=((16-phase)&15)-(direction===2||direction===3?16:0);
  for(let i=16+Number(horizontal);i<ram[0x47f];i+=4){
    ram[i]+=delta;
    ram[256+i]+=delta;
  }
}

// 00:2A5D, shared by the leader and NPCs. One aligned 32-byte layout.
function drawActor(ram,bank,base,offset,x,y,tile,layer){
  for(let q=0;q<4;q++){
    const priority=layer&(q<2?32:16)?128:0;
    for(let frame=0;frame<2;frame++){
      const part=spriteLayout(bank,base>>7,(base>>5)&3,q,frame);
      const i=frame*256+offset+q*4;
      ram[i]=y+part.dy;
      ram[i+1]=x+part.dx;
      ram[i+2]=tile+part.tile;
      ram[i+3]=part.flags|priority;
    }
  }
}

// 00:363F reloads only the listed slots. Slot 7 is loaded separately.
export function loadNpcTiles(files,id,vram){
  const images=files.get('maps/'+id+'.json')?.images;
  if(!Array.isArray(images)||images.length>6||vram.length<0x700)return false;
  const sources=[];
  for(const image of images){
    if(!Number.isInteger(image)||image<0||image>127)return false;
    const bank=files.get(image<64?'banks/03.bin':'banks/04.bin');
    const p=(image&63)*256;
    if(!bank||bank.length<p+256)return false;
    sources.push(bank.subarray(p,p+256));
  }
  sources.forEach((bytes,i)=>vram.set(bytes,(i+1)*256));
  return true;
}

export function loadSharedTiles(files,vram){
  const bank=files.get('banks/03.bin');
  if(!bank||bank.length<0x4000||vram.length<0x800)return false;
  vram.set(bank.subarray(0x3f00,0x4000),0x700);
  return true;
}

// 00:1F23, 1B99. Model the completed transfer, not the LCD wait.
export function loadLeaderTiles(ram,files,vram){
  const images=files.get('banks/0D.bin'),tiles=files.get('banks/03.bin');
  for(let i=0;i<5;i++){
    const slot=i===4?4:(ram[0x2a0]>>(2*i))&3;
    const p=0x204+32*slot;
    if(ram[p+2]&16)continue;
    const id=ram[p],image=images?.[0x2b70+id],start=image*256;
    if(!(image<64)||!tiles||start+256>tiles.length||vram.length<256)return null;
    vram.set(tiles.subarray(start,start+256));
    return {slot,id,image};
  }
  return null;
}

// 00:29E2. Reject unobserved table ranges rather than guessing a pose.
export function drawLeaderSprites(ram,bank){
  if(ram[0x45b]){
    ram.fill(0,0,16);
    ram.fill(0,256,272);
    return true;
  }
  const kind=ram[0x431],dir=(ram[0x436]&3)*32;
  const base=ram[0x437]&&(kind===0||kind===2)
    ?384+kind*128+dir
    :(ram[0x433]-64)*256+((ram[0x432]+dir)&255);
  if(base<0||base>=1024||base%32||base+32>bank.length)return false;
  const tile=ram[0x430];
  drawActor(ram,bank,base,0,ram[0x42e],ram[0x42f]+16,(tile<<4)|(tile>>4),ram[0x43b]);
  return true;
}

// Build both OAM pages before advancing NPC movement. Only unused Y is cleared.
export function drawNpcSprites(ram,bank){
  for(const {slot,offset,x,y} of assignNpcSprites(ram)){
    if(offset===160)break;
    const p=0x600+slot*16,base=(ram[p+5]&7)*128+(ram[p+5]&48)*2;
    drawActor(ram,bank,base,offset,x,y,ram[p+8],ram[p+6]);
  }
  for(let i=ram[0x47f];i<160;i+=4)ram[i]=ram[i+256]=0;
}

// 00:06B0 prepares a page. RST 10 can run without a subsequent DMA.
export function prepareSpritePage(ram,mode){
  ram[0x4ff]++;
  const page=0xc0+((ram[0x4ff]>>4)&1);
  if(!ram[0x7de])return ram[0x7df]=page;
  const base=(page-0xc0)*256;
  for(let i=0;i<(mode?144:160);i+=4){
    ram[0xc00+i]=ram[base+i]<90?ram[base+i]:0;
    for(let j=1;j<4;j++)ram[0xc00+i+j]=ram[base+i+j];
  }
  return ram[0x7df]=0xcc;
}

// Initial Start/Select page. Frame offsets are relative to the raw button.
// The menu contents are drawn separately after the window is enabled.
export function openingMenuWindow(vram,lcd,openAge,closeAge=-1){
  if(openAge===12){
    for(let y=0;y<18;y++){
      const row=0x1c00+y*32;
      vram.fill(0x75,row,row+20);
    }
  }
  if(openAge===14){
    lcd[10]=0;
    lcd[0]|=0x20;
  }
  if(closeAge===13)lcd[0]&=~0x20;
}

// 00:0943 reads the layout. These entry points and frame offsets are
// observations for the opening party, not a general menu script decoder.
export function openingMenuPanels(files,key,ram){
  const bank=files.get('banks/0B.bin');
  if(bank?.length!==16384||![8,4].includes(key))throw RangeError('opening menu');
  const layout=key===8
    ? [[0x72d5,15,16],[0x72dd,18,19],[0x72e8,21,30],[0x72ab,32,34]]
    : [[0x755d,15,25]];
  if(key===8&&(ram?.[0x2f6]>>4))
    layout.splice(3,1,[0x7340,32,35],[0x72ab,37,39]);
  return layout.map(([address,read,draw])=>{
    const at=address-0x4000;
    const x=bank[at]&31,y=bank[at+1]&31,width=bank[at+2],height=bank[at+3];
    if(!width||!height||x+width>20||y+height>18)throw RangeError('menu panel outside Window');
    return {address,read,draw,x,y,width,height};
  });
}

function menuFrame(width,height){
  const tiles=new Uint8Array(width*height);
  for(let row=0;row<height;row++){
    const offset=row*width,edge=row===0?0:row===height-1?2:1;
    tiles[offset]=[0xf7,0xfa,0xfc][edge];
    tiles.fill([0xf8,0xff,0xfd][edge],offset+1,offset+width-1);
    tiles[offset+width-1]=[0xf9,0xfb,0xfe][edge];
  }
  return tiles;
}

function menuGlyph(tiles,table,width,pos,code){
  if(code<0x4e)throw RangeError('unsupported menu command in glyph position');
  if(code<0x80){
    tiles[pos-width]=code<0x76?0xf0:0xf1;
    tiles[pos]=table[0x3aa0+code-0x4e];
  }else tiles[pos]=code;
}

// Field formation, WRAM-relative. The fifth slot bypasses C2A0.
export function partyOffset(order,slot){
  if(slot===4)return 0x280;
  if(!Number.isInteger(slot)||slot<0||slot>3)throw RangeError('unsupported party slot');
  return 0x200+32*((order>>(slot*2))&3);
}

// Visible, data-dependent spans of the first status/equipment Window.
export function partyDetailRows(files,ram,member,parent,first=0){
  if(!Number.isInteger(first)||first<0||first>2)throw RangeError("invalid first equipment slot");
  const table=files.get('banks/0F.bin');
  if(![0,2].includes(parent)||table?.length!==0x4000||
     !Number.isInteger(member)||member<0x200||member>0x280||member%32||ram.length<member+32)
    throw RangeError('unsupported party detail');
  const rows=[];
  const read=offset=>ram[member+offset];
  function digits(value,width){
    const n=Math.min(value,10**width-1);
    return Array.from(String(n).padStart(width),c=>c===' '?0xff:0x80+Number(c));
  }
  function add(x,y,tiles){
    rows.push({x,y,tiles:Uint8Array.from(tiles)});
  }
  // Equipment overlays the right side of the HP row from column 7.
  const hp=offset=>digits(read(offset)+256*read(offset+1),3);
  add(1,3,[...hp(7),0x74,...hp(9)].slice(0,parent===2?6:7));
  for(const [i,offset] of [11,14,12,13].entries())add(2,7+i*3,digits(read(offset),2));
  for(let i=0;i<6;i++){
    const id=read(15+(first+i)*2),uses=read(16+(first+i)*2);
    const tiles=new Uint8Array(22).fill(0xff);
    if(id!==0xff){
      for(let k=0;k<8;k++){
        const code=table[0x2640+8*id+k];
        if(code===0x3c||code===0x3d)tiles[11+k]=0x77+code-0x3c;
        else if(code===0x2f)tiles[11+k]=0x74;
        else menuGlyph(tiles,table,11,11+k,code);
      }
      tiles.set(uses===0xfe?[0xff,0xf2]:digits(uses,2),20);
    }
    add(6,5+i*2,tiles.subarray(0,11));
    add(6,6+i*2,tiles.subarray(11));
  }
  const name=new Uint8Array(8).fill(0xff);
  for(let i=0;i<4;i++)menuGlyph(name,table,4,4+i,read(i));
  add(3,1,name.subarray(0,4));
  add(3,2,name.subarray(4));
  // Equipment covers the species label, even though the driver reads it.
  if(parent===0){
    const species=new Uint8Array(16).fill(0xff);
    const offset=0x2ec0+8*read(4);
    for(let i=0;i<8;i++)menuGlyph(species,table,8,8+i,table[offset+i]);
    add(11,1,species.subarray(0,8));
    add(11,2,species.subarray(8));
  }
  return rows;
}

// The companion overlaps the lower border of the first four rows.
export function openingPartyPanel(files,ram,{address,width,height,x,y}){
  const companion=address===0x7340;
  if(address!==0x72e8&&!companion)return null;
  const count=companion?1:4;
  const bank=files.get('banks/0B.bin'),table=files.get('banks/0F.bin');
  if(width!==13||height!==2*count+2||bank?.length!==16384||table?.length!==16384||ram.length<=0x2a0)
    throw RangeError('unsupported party layout');
  const tiles=menuFrame(width,height),positions=[];
  const portraits=[],statuses=[];
  let pc=address-0x4000+4;
  function expect(cmd){
    if(bank[pc++]!==cmd)throw RangeError('unsupported party command');
  }
  function member(){
    return partyOffset(ram[0x2a0],bank[pc++]);
  }
  function hp(pos,offset){
    const at=member()+offset;
    const value=Math.min(999,ram[at]|ram[at+1]<<8);
    const digits=String(value).padStart(3);
    for(const digit of digits)tiles[pos++]=digit===' '?0xff:0x80+Number(digit);
  }
  for(let i=0;i<count;i++){
    const row=2+i*2,top=(row-1)*width,bottom=row*width;
    expect(2);
    expect(0x2e);
    positions.push(y+row,x-1);
    expect(1);
    expect(8);
    const actor=member();
    portraits.push(ram[actor+4]);
    statuses.push(ram[actor+6]);
    expect(3);
    for(let col=3;col<=6;col++)menuGlyph(tiles,table,width,top+col,bank[pc++]);
    expect(0x24);
    hp(top+7,7);
    expect(5);
    for(let col=1;col<=2;col++)menuGlyph(tiles,table,width,bottom+col,bank[pc++]);
    expect(0x1f);
    const at=member();
    for(let j=0;j<4;j++)menuGlyph(tiles,table,width,bottom+3+j,ram[at+j]);
    const separator=bank[pc++];
    if(separator===0x2f)tiles[bottom+7]=0x74;
    else menuGlyph(tiles,table,width,bottom+7,separator);
    expect(0x3b);
    hp(bottom+9,9);
    expect(i===count-1?0:6);
  }
  return {tiles,positions,portraits,statuses,portraitOffset:companion?0x200:0};
}

// 08 copies only the first eight tiles of the field image per display row.
export function loadPartyPortraits(files,vram,panel){
  const images=files.get('banks/0D.bin'),tiles=files.get('banks/03.bin');
  const start=panel.portraitOffset;
  if(images?.length!==16384||tiles?.length!==16384||vram.length<start+128*panel.portraits.length)
    throw RangeError('party image data');
  panel.portraits.forEach((id,i)=>{
    const image=images[0x2b70+id];
    if(!(image<64))throw RangeError('party image index');
    vram.set(tiles.subarray(image*256,image*256+128),start+128*i);
  });
}

// 00:0D3E and 00:1661. Each 08 adds a four-byte record at C7A6.
// The first matching status bit in the priority table controls the pose.
export function menuActors(files,panel){
  const table=files.get('banks/0F.bin'),poses=files.get('banks/01.bin');
  const images=files.get('banks/0D.bin');
  const records=new Uint8Array(panel.portraits.length*4);
  panel.portraits.forEach((id,i)=>{
    let kind=0;
    for(let j=0;j<8;j++){
      const bit=table[0x238+j];
      if(panel.statuses[i]&(1<<bit)){kind=bit+1;break;}
    }
    const slot=panel.portraitOffset/128+i;
    const pose=poses[0x300+images[0x2b70+id]];
    records.set([table[0x240+kind]|slot,pose===1?5:pose,
      (panel.positions[i*2]-1)*8,(panel.positions[i*2+1]+2)*8],i*4);
  });
  return records;
}

// Advance once per 00:1785, including calls between screen refreshes.
export function advanceMenuPose(clock){
  clock.count=(clock.count+1)&15;
  if(!clock.count)clock.phase^=1;
  return clock.phase;
}

// 00:17AB. Produce only the portrait portion of CC00, excluding cursors.
export function menuPortraitOam(files,records,phase){
  const table=files.get('banks/0F.bin'),out=new Uint8Array(records.length*4);
  for(let i=0;i<records.length;i+=4){
    const flags=records[i],pose=records[i+1];
    const moving=Boolean(phase&&(flags&64));
    const layout=0x200+(moving?24:0)+(flags&16?12:0)+(pose&3)*4;
    for(let q=0;q<4;q++){
      const tile=table[layout+q],at=i*4+q*4;
      out[at]=records[i+2]+table[0x230+q*2];
      out[at+1]=records[i+3]+table[0x231+q*2]+(moving&&!(pose&4)?1:0);
      out[at+2]=(flags&7)*8+(tile&15);
      out[at+3]=(flags&8)*2|(tile&0xf0);
    }
  }
  return out;
}

// 0B:72AB only. The marker records a row/column pair without printing.
export function openingMenuList(files,{address,width,height}){
  if(address!==0x72ab)return null;
  const bank=files.get('banks/0B.bin'),table=files.get('banks/0F.bin');
  if(width!==8||height!==15||bank?.length!==16384||table?.length!==16384)
    throw RangeError('unsupported menu list layout');
  const tiles=menuFrame(width,height),positions=[];
  let row=2,col=1;
  for(let pc=address-0x4000+4;pc<0x32d5;pc++){
    const code=bank[pc];
    if(code===0)return {tiles,positions};
    if(code===6){
      row+=2;
      col=1;
      continue;
    }
    if(row>=height-1||col>=width-1)throw RangeError('menu list overflow');
    if(code===0x2e){
      positions.push(row,col-1);
      continue;
    }
    menuGlyph(tiles,table,width,row*width+col++,code);
  }
  throw RangeError('unterminated menu list');
}

// Initial Start page only. Read the two short text streams following the
// layout headers. Build the result separately so C800 cannot supply glyphs.
export function lowerMenuTiles(files,ram,{address,width,height}){
  const bank=files.get('banks/0B.bin');
  if(address!==0x72d5&&address!==0x72dd)return null;
  const money=address===0x72d5;
  if(height!==3||width!==(money?10:8)||bank?.length!==16384||ram.length<=0x2d9)
    throw RangeError('unsupported lower menu layout');
  const tiles=menuFrame(width,height);
  let pos=width+1;
  function digits(value,n){
    const text=String(value).padStart(n);
    for(const ch of text)tiles[pos++]=ch===' '?0xff:0x80+Number(ch);
  }
  let pc=address-0x4000+4;
  if(bank[pc++]!==3)throw RangeError('unsupported menu text prefix');
  if(money){
    if(bank[pc++]!==0x1e||bank[pc++]!==0)throw RangeError('unsupported money source');
    // 00:132C. All bits set skips the usual decimal conversion.
    const amount=ram[0x2a2]|ram[0x2a3]<<8|ram[0x2a4]<<16;
    if(amount===0xffffff)throw RangeError('unsupported money sentinel');
    digits(Math.min(amount,999999),6);
    tiles.set([0xc4,0xe6],pos);
  }else{
    function literal(){
      const glyph=bank[pc++];
      if(glyph<0x80||glyph>0xef)throw RangeError('unsupported menu glyph');
      tiles[pos++]=glyph;
    }
    for(let i=0;i<3;i++)literal();
    if(bank[pc++]!==0x2c)throw RangeError('unsupported counter');
    digits(Math.min(ram[0x2d9],99),2);
    literal();
  }
  if(bank[pc]!==0)throw RangeError('unterminated menu text');
  return tiles;
}

// 00:0B0F. C800 is reused for each rectangle, with no padding between rows.
export function drawMenuPanel(vram,tiles,{x,y,width,height}){
  for(let row=0;row<height;row++){
    const src=row*width;
    vram.set(tiles.subarray(src,src+width),0x1c00+(y+row)*32+x);
  }
}

// 01:5E7D / 5EDC. Only the first 448 bytes are contiguous in the spare map.
// count allows inspection when the transfer spans frame boundaries.
export function transferMenuTerrain(vram,restore=false,count=512){
  if(vram.length<8192||!Number.isInteger(count)||count<0||count>512)throw new RangeError('menu terrain transfer');
  function copy(tile,backup,size){
    const src=restore?backup:tile,dst=restore?tile:backup;
    vram.copyWithin(dst,src,src+Math.min(count,size));
    count-=Math.min(count,size);
  }
  copy(0x1600,0x1e40,448);
  for(let i=0;i<8&&count;i++)copy(0x17c0+i*8,0x1c14+i*32,8);
}

// 00:1F55. Each entry selects four consecutive 2bpp tiles.
export function loadTerrainTiles(files,id,vram){
  const set=files.get('maps/'+id+'.json')?.terrain?.set;
  const lists=files.get('banks/07.bin'),bank=files.get('banks/02.bin');
  if(!Number.isInteger(set)||set<0||set>=64||vram.length<0x1800||
     lists?.length!==16384||bank?.length!==16384)return false;
  for(let i=0;i<32;i++){
    const start=lists[0x3800+set*32+i]*64;
    vram.set(bank.subarray(start,start+64),0x1000+i*64);
  }
  return true;
}

// 00:21EA. Mode zero exchanges a row of tiles 30 and 31 (00:21C2).
// Modes 1..3 rotate the last tile right by that many pixels.
export function animateTerrainRow(vram,cursor,mode){
  if(!Number.isInteger(mode)||mode<0||mode>3)throw RangeError('terrain animation');
  if(mode)return scrollTerrainRow(vram,cursor,mode);
  if(cursor<0||cursor>46||(cursor&17))return cursor;
  for(const delta of [0,1,16,17]){
    const p=0x1780+cursor+delta;
    [vram[p],vram[p+64]]=[vram[p+64],vram[p]];
  }
  return nextTerrainRow(cursor);
}

function nextTerrainRow(cursor){
  return cursor===14?32:cursor===46?0:cursor+2;
}

export function scrollTerrainRow(vram,cursor,speed){
  if(!speed||cursor<0||cursor>46||(cursor&17))return cursor;
  const shift=speed&15;
  for(let i=0;i<2;i++){
    const p=0x17c0+cursor+i;
    const row=vram[p]<<8|vram[p+16];
    const value=(row>>>shift|row<<(16-shift))&65535;
    vram[p]=value>>8;
    vram[p+16]=value&255;
  }
  return nextTerrainRow(cursor);
}

// 20DB, 2104/212C and 2155/2178. Use terrain before exits and actors
// replace cell values. x/y are byte coordinates, offset is relative to 9800.
export function placeBackground(bg,terrain,{x,y,offset=0,layer=0,strip='view'}){
  if(bg.length!==1024||terrain.length!==4096||![0,32].includes(layer)||
     !['view','row','column'].includes(strip)||!Number.isInteger(offset)||
     offset<0||offset>=1024||(offset&33))throw RangeError('background');
  for(let j=0;j<(strip==='row'?1:9);j++){
    for(let i=0;i<(strip==='column'?1:11);i++){
      const sx=(x+i)&255,sy=(y+j)&255;
      const cell=sx<64&&sy<64?terrain[sy*64+sx]:0;
      const tile=((cell&32)===layer?cell&31:layer?1:2)*4;
      const p=((offset+j*64)&992)|((offset+i*2)&31);
      bg[p]=tile;
      bg[p+1]=tile+1;
      bg[p+32]=tile+2;
      bg[p+33]=tile+3;
    }
  }
}

// 20C8, 1FAB and 200F–20C7. Input is an accepted step, not a joypad mask.
export function fieldCamera(player){
  return {x:(player.x-5)&255,y:(player.y-4)&255,offset:0,direction:0,
    scy:0,scx:8,lcdY:0,lcdX:8,pending:null};
}

export function advanceCamera(c,step=0){
  if(!Number.isInteger(step)||step<0||step>4)throw RangeError('step');
  c.lcdY=c.scy;
  c.lcdX=c.scx;
  const edge=c.pending;
  c.pending=null;
  if(c.direction){
    const horizontal=c.direction>=3;
    const axis=horizontal?'scx':'scy';
    if(edge&&c.direction===1)c.offset=(c.offset+64)&1023;
    if(edge&&c.direction===4)c.offset=(c.offset&992)|((c.offset+2)&31);
    c[axis]=(c[axis]+(c.direction===1||c.direction===4?1:-1))&255;
    if((c[axis]&15)===(horizontal?8:0))c.direction=0;
  }
  if(step){
    if(c.direction)throw RangeError('step during scroll');
    const dx=Number(step===4)-Number(step===3),dy=Number(step===1)-Number(step===2);
    c.direction=step;
    c.x=(c.x+dx)&255;
    c.y=(c.y+dy)&255;
    const offset=(x,y)=>((c.offset+x*2)&31)|((c.offset+y*64)&992);
    const next=offset(dx,dy);
    c.pending={x:(c.x+(dx>0?10:0))&255,y:(c.y+(dy>0?8:0))&255,
      strip:dx?'column':'row',offset:offset(dx>0?11:dx,dy>0?9:dy)};
    // Down/right commit the new origin only after the edge transfer.
    if(dx+dy<0)c.offset=next;
  }
  return edge;
}

// 298A → 1BF0. Call on arrival, after movement has been accepted.
// Only numbered terrain events with a direct or saved destination.
export function fieldTransfer(files,id,field,player,saved){
  const {x,y,direction}=player;
  if(![x,y,direction].every(Number.isInteger)||x<0||x>=64||y<0||y>=64||direction<0||direction>3)return null;
  const cell=field.cells[y*64+x];
  if(!(cell&64))return null;
  const index=cell&31;
  const event=files.get('events/'+id+'.json')?.find(e=>e.source==='地形'&&e.index===index);
  if(!event||![5,6].includes(event.type)||!Number.isInteger(event.number)||event.number<0||event.number>255)return null;
  const returning=event.type===6&&event.number===255;
  const offset=(event.type-5)*1024+event.number*4;
  const record=returning?saved:files.get('banks/07.bin')?.subarray(offset,offset+4);
  if(record?.length!==4)return null;
  const [lo,hi,px,py]=record,target=hex(lo+256*hi);
  if(!files.has('maps/'+target+'.json'))return null;
  const next={x:px&63,y:py&63,direction:px>>6};
  const origin={address:files.get('maps/'+id+'.json').address,x,y,direction};
  return {index,event,id:target,player:next,camera:fieldCamera(next),
    saved:returning?Array.from(saved):savePosition(origin,py),skipTerrainLoad:Boolean(py&64)};
}

// Standing on foot after a normal transfer. No opening RNG or movement tick.
export function arrivalSprites(field,bank,{kind,base,priority=0}){
  const r=placedNpcState(field),camera=fieldCamera(field.player);
  r.set([camera.x,camera.y,80,64,0,kind,base&255,base>>8],0x42c);
  r[0x436]=field.player.direction;
  r[0x43b]=priority;
  if(!drawLeaderSprites(r,bank))throw RangeError('Unknown leader pose');
  drawNpcSprites(r,bank);
  return r;
}

// 00:3E80 / 3EC6. Clamp each shade independently for BG and both OBJ palettes.
function fieldPalette(limit){
  let palette=0;
  for(let shift=0;shift<8;shift+=2)
    palette|=Math.min(limit,(0xd2>>shift)&3)<<shift;
  return palette;
}

// Measured timings for the 4833 / 489D doorway only, from the first fade write.
// The first DMA after blanking precedes the first visible row by nine frames.
export function northExitFrame(frame,initialCounter,route='out'){
  const resume=route==='out'?46:route==='back'?45:route==='reuse'?21:0;
  const pause=route==='out'?11:route==='back'?12:0;
  if(!resume||!Number.isInteger(frame)||frame<0||frame>resume+30)throw RangeError('north exit frame');
  const fadeIn=resume+9;
  const limit=frame<21?2-Math.floor(frame/7):frame<fadeIn?0:1+Math.floor((frame-fadeIn)/7);
  const dma=frame<=20||frame>=resume;
  const elapsed=frame<=20?frame:frame<resume?20:frame-pause;
  const counter=(initialCounter+elapsed)&255;
  return {palette:fieldPalette(limit),page:0xc0+((counter>>4)&1),dma,
    destination:frame>=resume,npcs:frame>=resume+30};
}

// Rev 0 opening, starting with the first field pass. The terrain update
// precedes input. Dialogue returns at the start of a pass, menus mid-pass.
export function openingTerrainClock(){
  return {phase:'field',opening:true,remaining:0};
}

// Actions are accepted field requests, not raw button masks. Menu return
// covers cancelling the initial Start/Select page with B, without a selection.
export function terrainFrame(clock,{talk=false,returned=false,menu=false,cancel=false,images=0}={}){
  const update=clock.phase==='field';
  if(clock.opening){
    clock.opening=false;
    clock.phase='delay';
    clock.remaining=5;
  }else if(clock.phase==='delay'){
    if(--clock.remaining===0)clock.phase='field';
  }else if(clock.phase==='talk'){
    if(returned)clock.phase='field';
    return returned;
  }else if(clock.phase==='menu'){
    if(cancel){
      if(!Number.isInteger(images)||images<0||images>6)throw RangeError('NPC image count');
      // From first filtered B until 31FF, including the leader reload.
      clock.remaining=13+2*images;
      clock.phase='delay';
    }
  }else if(menu)clock.phase='menu';
  else if(talk)clock.phase='talk';
  return update;
}
