import {openingMenuPanels,openingPartyPanel,partyOffset,npcFrame,npcMovementDifference} from './field.mjs';

// Static south-facing placement or a pre-poll snapshot from frontSpeaker.
export function reserveTalk(field,events,names,speaker){
  const {player,actors}=field;
  if(player.remaining)return;
  // Files numbers the active slots from 1, WRAM from 0.
  const npc=speaker?actors.find(a=>a.slot===speaker.slot+1&&a.type===speaker.type&&a.event===speaker.event):
    actors.find(a=>a.x===player.x&&a.y===player.y+1);
  if(!npc)return;
  const event=events.find(e=>e.source==='NPC'&&e.index===npc.number&&
    e.type===npc.type&&e.number===npc.event);
  const page=event?.page;
  if(!page)return;
  const name=names[page.partyIndex];
  if(!name)return;
  const glyphs=Array.isArray(name)?[...name,...page.codes]:Array.from(name+page.text);
  return {event,glyphs,count:0,
    phase:'opening',delay:5};
}

// One call per following frame, with FF89 at the start of the frame.
// Bit events may coincide (last glyph and page wait, poll and accept).
export const GLYPH=1, WAIT=2, POLL=4, ACCEPT=8, RETURN=16;
export function advanceTalk(t,keys,speed=6,mask=0){
  let flags=0;
  switch(t.phase){
    case 'opening':
      if(--t.delay)return 0;
      t.phase='text';
      break;
    case 'text':
      break;
    case 'release':
      if(keys)return 0;
      t.phase='poll';
      return 0;
    case 'poll':
      if(!keys)return POLL;
      t.phase='closing';
      t.delay=4;
      return POLL|ACCEPT;
    case 'closing':
      if((t.delay===4&&keys)||--t.delay)return 0;
      t.phase='field';
      return RETURN;
    case 'field': return 0;
  }
  if(t.delay)--t.delay;
  else {
    t.count++;
    flags=GLYPH;
    t.delay=(speed*2)&255;
  }
  const buttons=keys&~mask;
  if(buttons&1)t.delay=0;
  else if(t.delay&&(buttons&2))t.delay++;
  if(t.delay===0&&t.count===t.glyphs.length){
    t.phase='release';
    return flags|WAIT;
  }
  // Wait a frame for the next glyph even while fast-forwarding.
  return flags;
}

// Snapshot at the end of frame 12856. The field first polls seven frames later.
export function openingInput(){
  return {previous:0,filtered:0,lastAction:1,repeat:30,pending:6};
}

export function sampleInput(s,raw){
  const keys=s.filtered;
  // 0080 copies forward across overlapping C770..C773.
  s.filtered=raw&s.previous;
  s.previous=raw;
  return keys;
}

export function requestTalk(s,keys){
  if(s.pending){s.pending--;return false;}
  return Boolean(repeatedKeys(s,keys)&1);
}

function repeatedKeys(s,keys){
  if(keys!==s.lastAction){
    s.lastAction=keys;
    s.repeat=30;
  }else if(--s.repeat)return 0;
  else s.repeat=5;
  return keys;
}

// Start's upper-left list. One 16x16 cursor, assembled from four OAM entries.
export function startMenuCursor(files,positions){
  const offsets=files.get('banks/0F.bin')?.slice(0x230,0x238);
  if(offsets?.length!==8||!positions.length||positions.length%2)
    throw RangeError('invalid menu cursor data');
  return {positions,offsets,index:0,queued:0,previous:0,filtered:0,lastAction:0,repeat:30};
}

// Bank 01, Rev 0. The upper-left list dispatches by ordinal at 54B5.
const startTargets=[0x54f8,0x5573,0x55fd,0x5919,0x5a89,0x5df8];
function startDecision(index,action){
  if(action&2)return {index:0xff,pc:0x5eb1};
  if(index>=startTargets.length)throw RangeError('unknown Start item');
  return {index,pc:startTargets[index]};
}

// 01:5BAD rebuilds C380 from the party panels, not the left menu labels.
export function partyMenuCursor(files,ram,parent){
  if(parent!==0&&parent!==2)throw RangeError('unsupported party menu');
  const positions=[];
  for(const panel of openingMenuPanels(files,8,ram)){
    const party=openingPartyPanel(files,ram,panel);
    if(party)positions.push(...party.positions);
  }
  return {...startMenuCursor(files,positions),parent,order:ram[0x2a0]};
}

function menuDecision(s,action){
  if(s.parent===undefined)return startDecision(s.index,action);
  if(action&2)return {index:0xff,pc:0x548e,restore:s.parent};
  return {index:s.index,pc:0x5e0d,member:partyOffset(s.order,s.index)};
}

// Sample throughout opening. The caller enables polling one frame before
// the first visible cursor. Selection -> CC90 -> FE90 spans two frames.
export function advanceMenuCursor(s,raw,poll=true){
  const keys=sampleInput(s,raw);
  const at=s.queued*2;
  s.queued=s.index;
  // The caller takes over on the dispatch frame. Do not poll the old list again.
  if(s.pendingDecision){
    s.decision=s.pendingDecision;
    delete s.pendingDecision;
  }
  if(poll&&!s.decision){
    const action=repeatedKeys(s,keys);
    if(!(action&0xf0)&&(action&3))s.pendingDecision=menuDecision(s,action);
    const delta=action&0x80?1:action&0x60?-1:action&0x10?1:0;
    const count=s.positions.length/2;
    if(action&0xc0){
      // Vertical search falls back to the list boundary even in another column.
      const column=s.positions[s.index*2+1];
      let next=s.index+delta;
      while(next>=0&&next<count&&s.positions[next*2+1]!==column)next+=delta;
      s.index=(next+count)%count;
    }else s.index=(s.index+count+delta)%count;
  }
  return cursorOam(s,at);
}

export function equipmentCursor(files){
  const positions=[];
  for(let i=0;i<8;i++)positions.push(6+2*i,4);
  return {...startMenuCursor(files,positions),first:0,queuedFirst:0,busy:0};
}

// Stable selection boundaries, after the input filter and before redraw.
// Resolve the second A separately with equipmentExchange.
export function equipmentDecision(s,parent,button){
  if(![0,2].includes(parent)||!['A','B'].includes(button))
    throw RangeError('unsupported equipment action');
  if(button==='B'){
    if(s.mode){
      delete s.mode;
      delete s.sourceSlot;
      return {target:'equipment',index:s.index,first:s.first};
    }
    return {target:'party',pc:parent===0?0x556b:0x5646};
  }
  if(s.mode)throw RangeError('use equipmentExchange for second selection');
  s.mode=parent===0?'swap':'inventory';
  s.sourceSlot=s.index;
  const marker=cursorOam(s,2*(s.index-s.first));
  if(parent===0)for(let i=1;i<16;i+=4)marker[i]+=8;
  return {target:s.mode,index:s.index,marker};
}

// Preview only the two-byte records. No changes to the caller's RAM.
// For inventory legality and stat changes use openingEquipmentChange below.
export function equipmentExchange(s,ram,member,choice){
  const swap=s.mode==='swap';
  const slot=s.sourceSlot;
  if(![0x200,0x220,0x240,0x260,0x280].includes(member)||ram.length<0x2d9||
     !Number.isInteger(slot)||slot<0||slot>=8)
    throw RangeError('invalid equipment source');
  const from=member+15+2*slot;
  let to;
  if(swap){
    if(!Number.isInteger(s.index)||s.index<0||s.index>=8)throw RangeError('invalid destination');
    to=member+15+2*s.index;
  }else{
    if(s.mode!=='inventory'||!Number.isInteger(choice)||choice<0||choice>16)
      throw RangeError('invalid inventory choice');
    to=choice===16?null:0x2b9+2*choice;
  }
  if(to===from)return {target:ram[from]===0xff?'party':'equipment',writes:[]};
  const pair=at=>[ram[at],ram[at+1]];
  const writes=[{at:from,bytes:to===null?[0xff,0xff]:pair(to)}];
  if(to!==null)writes.push({at:to,bytes:pair(from)});
  return {target:'equipment',writes};
}

// Rev 0, party members including the fifth slot. A rejected change can still affect
// stats when testing an artificial type 02 member with removable gear.
export function openingEquipmentChange(files,s,ram,member,choice){
  const exchange=equipmentExchange(s,ram,member,choice);
  const bank=files.get('banks/0C.bin');
  const kind=ram[member+5];
  if(s.mode!=='inventory'||kind>3||bank?.length!==0x4000)
    throw RangeError('unsupported equipment profile');
  const {at,bytes}=exchange.writes[0];
  const record=id=>bank.subarray(0x2f80+8*id,0x2f88+8*id);
  const old=ram[at],incoming=bytes[0];
  const reject={target:'equipment',accepted:false,writes:[]};
  if(old!==255&&(member===0x280||(record(old)[0]&4)))return reject;
  if(old===255&&incoming===255)return {...exchange,accepted:true};
  if(kind===3){
    const values=Uint8Array.from(ram.subarray(member+7,member+15));
    const hp=new DataView(values.buffer);
    function adjust(id,sign){
      if(id===255)return;
      const code=bank[0x3b40+id],units=(code&15)+1;
      const max=(hp.getUint16(2,true)+sign*9*units)&0xffff;
      hp.setUint16(2,max,true);
      const current=hp.getUint16(0,true);
      hp.setUint16(0,sign>0?current+9*units:Math.min(current,max),true);
      for(const [mask,i] of [[128,4],[64,5],[16,7]])
        if(code&mask)values[i]+=sign*2*units;
    }
    adjust(old,-1);
    adjust(incoming,1);
    for(const write of exchange.writes){
      const pair=write.bytes;
      if(pair[0]===255)continue;
      if(!(record(pair[0])[2]&128))pair[1]>>=1;
      if(write.at!==at&&!pair[1])pair.fill(255);
    }
    exchange.writes.push({at:member+7,bytes:[...values]});
    return {...exchange,accepted:true};
  }
  const next=record(incoming);
  for(let slot=member+15;slot<member+31;slot+=2){
    if(slot!==at&&(record(ram[slot])[2]&next[2]&15))
      return reject;
  }
  const stats=Uint8Array.from(ram.subarray(member+11,member+15));
  function apply(item,sign){
    if(item[2]&15)stats[3]+=sign*item[4];
    if(item[2]&0x40){
      for(let i=0;i<4;i++)if(item[5]&(0x80>>i))stats[i]+=sign*(item[5]&15);
    }
  }
  apply(record(old),-1);
  if(kind===2&&incoming!==255)
    return {...reject,writes:[{at:member+11,bytes:[...stats]}]};
  apply(next,1);
  exchange.writes.push({at:member+11,bytes:[...stats]});
  return {...exchange,accepted:true};
}

// Direction input only. Keep the visible window and sprite on the same frame.
export function advanceEquipmentCursor(s,raw){
  const keys=sampleInput(s,raw);
  const first=s.queuedFirst,index=s.queued;
  s.queuedFirst=s.first;
  s.queued=s.index;
  // During a scroll, input sampling continues but the repeat counter pauses.
  if(s.busy)s.busy--;
  else{
    const action=repeatedKeys(s,keys);
    const delta=action&0x80?1:action&0x60?-1:action&0x10?1:0;
    s.index=Math.max(0,Math.min(7,s.index+delta));
    const next=Math.max(s.index-5,Math.min(s.index,s.first));
    if(next!==s.first){
      s.first=next;
      s.busy=3;
    }
  }
  return {index,first,oam:cursorOam(s,2*(index-first))};
}

function cursorOam(s,at){
  const oam=new Uint8Array(16);
  for(let q=0;q<4;q++){
    oam[q*4]=s.positions[at]*8+s.offsets[q*2];
    oam[q*4+1]=s.positions[at+1]*8+s.offsets[q*2+1];
    oam[q*4+2]=0x78+q;
  }
  return oam;
}

// Normal field only (FF8B = 0), command 1F 00. Preserve all four slots.
export function leaderName(ram){
  const start=0x200+32*(ram[0x2a0]&3);
  return Array.from(ram.subarray(start,start+4));
}

// Opening line, with one 8-pixel row above for voiced kana marks.
export function openingLine(files,page,name,count){
  const font=files.get('banks/04.bin'),table=files.get('banks/0F.bin');
  const codes=[...name,...page.codes],width=codes.length*8;
  const pixels=new Uint8Array(width*16);
  function stamp(id,x,y){
    if(id<128||id>255)throw RangeError('未対応の文字番号');
    for(let row=0;row<8;row++){
      const bits=font[0x801+(id-128)*16+row*2];
      for(let bit=0;bit<8;bit++)pixels[(row+y)*width+x+bit]=3*((bits>>(7-bit))&1);
    }
  }
  for(let i=0;i<Math.min(count,codes.length);i++){
    const code=codes[i];
    if(code<0x4e)throw RangeError('文字列に制御命令があります');
    if(code<128)stamp(code<0x76?0xf0:0xf1,i*8,0);
    stamp(code<128?table[0x3aa0+code-0x4e]:code,i*8,8);
  }
  return {pixels,width,x:8,y:88};
}

// Normal A interaction, on foot. Slot order matters even when the first
// candidate fails the layer test. Offsets are signed pixels, not tile counts.
export function frontSpeaker(ram){
  const dx=[0,0,-1,1],dy=[1,-1,0,0],dir=ram[0x436];
  if(ram[0x43d]||dir>3)return {reason:'busy'};
  const x=ram[0x42c]+(ram[0x42e]>>4)+dx[dir];
  const y=ram[0x42d]+(ram[0x42f]>>4)+dy[dir];
  if(x<0||x>=64||y<0||y>=64)return {reason:'outside'};
  if(!(ram[0x1000+y*64+x]&128))return {reason:'empty',x,y};
  const signed=n=>n<128?n:n-256;
  for(let slot=0;slot<16;slot++){
    const p=0x600+16*slot;
    if(ram[p]&128)continue;
    const ox=signed(ram[p+1]),oy=signed(ram[p+3]);
    if(((ram[p]+Math.sign(ox))&63)!==x||ram[p+2]+Math.sign(oy)!==y)continue;
    const a=ram[0x434]&3,b=ram[p+11]&3;
    if(a&&b&&!(a&b))return {reason:'layer',x,y};
    return {reason:'found',x,y,slot,ox,oy,type:ram[p+10],event:ram[p+9]};
  }
  return {reason:'missing',x,y};
}

// Follow one ordinary step already in progress. Occupancy leads the sprite.
export function interruptedWalk({x,y},{dx,dy}){
  if(!Number.isInteger(dx)||!Number.isInteger(dy)||!!dx===!!dy||Math.abs(dx||dy)>16)return;
  return {x,y,dx,dy,targetX:(x+Math.sign(dx))&63,targetY:(y+Math.sign(dy))&63};
}

export function advanceWalk(w,paused){
  if(paused||(!w.dx&&!w.dy))return;
  if(Math.abs(w.dx||w.dy)===16){
    w.x=w.targetX;
    w.y=w.targetY;
    w.dx=w.dy=0;
  }else{
    w.dx+=Math.sign(w.dx);
    w.dy+=Math.sign(w.dy);
  }
}

// First call is the A reservation frame, after two consecutive A samples.
export function advanceConversationStep(model,raw){
  const keys=sampleInput(model.input??={previous:1,filtered:1},raw);
  if(model.reserved)advanceTalk(model.talk,keys);
  advanceWalk(model.walk,model.reserved&&model.talk.phase!=='field');
  model.reserved=true;
}

// 30D9–30F9. Turn toward the player without changing an in-flight pixel delta.
export function faceSpeaker(ram,slot){
  if(!Number.isInteger(slot)||slot<0||slot>=16||ram[0x436]>3)return;
  const p=0x605+16*slot,pose=ram[p]&15;
  if(pose!==3)ram[p]=(ram[0x436]^1)*0x50+pose;
}

// 0A44: the dialogue border occupies the start of the field buffer.
// Text is rendered separately. Closing the window leaves these tiles in WRAM.
export function openingWindow(ram){
  for(let row=0;row<8;row++){
    const at=0x1000+20*row;
    const edge=row===0?0xf7:row===7?0xfc:0xfa;
    ram[at]=edge;
    ram.fill(edge===0xfa?0xff:edge+1,at+1,at+19);
    ram[at+19]=edge+(edge===0xfa?1:2);
  }
}

// Fixed opening path only. The reservation frame still has a field update.
export function advanceNpcTalk(p,frame,raw){
  const keys=sampleInput(p.input??={previous:1,filtered:1},raw);
  if(!p.reserved){
    faceSpeaker(p.model,p.slot);
    p.facing=p.model[0x605+16*p.slot]>>6;
    p.reserved=frame;
  }else{
    if(frame===p.reserved+1)openingWindow(p.model);
    if(advanceTalk(p.talk,keys)&RETURN)p.resume=frame;
  }
  if(frame!==p.reserved&&!p.resume)return;
  const draw=npcFrame(p.model,p.table);
  const at=0x600+16*p.slot;
  if(frame===p.reserved)p.walking=Boolean(p.model[at+1]||p.model[at+3]);
  if(p.walking&&p.resume&&!p.model[at+1]&&!p.model[at+3])p.arrival??=frame;
  return draw;
}

export function compareNpcTalk(p,frame,ram){
  const diff=npcMovementDifference(p.model,ram);
  if(diff!==undefined)p.mismatch??=frame+' / '+(0xc000+diff).toString(16).toUpperCase();
  if(ram[0x443]!== (p.resume?255:1)||ram[0x442]!== (p.resume?255:8))p.mismatch??=frame+' / 予約';
}
